import { Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import argon2 from 'argon2';
import { ADMIN_ROLE, isStrongPassword, PASSWORD_RULE, USER_STATUS_LABELS, type AppUser, type AppUserInput, type UserStatus } from '@foodland/shared';
import { changed, describeChanges } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { AppUser as UserRow } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';

/**
 * `app_user.full_name` là một cột; FE tách "Họ và tên đệm" / "Tên".
 * [GIẢ ĐỊNH] Tên là từ cuối của họ tên, phần còn lại là họ và tên đệm (đúng với tên người Việt thông thường).
 */
export const splitName = (fullName: string): { lastName: string; firstName: string } => {
  const parts = fullName.trim().split(/\s+/);
  const firstName = parts.pop() ?? '';
  return { lastName: parts.join(' '), firstName };
};
export const joinName = (lastName: string, firstName: string) => `${lastName.trim()} ${firstName.trim()}`.trim();

const toAppUser = (row: Pick<Selectable<UserRow>, 'userId' | 'userCode' | 'fullName' | 'email' | 'phone' | 'jobTitle' | 'roleCode' | 'employeeId' | 'status' | 'twoFactorEnabledAt'>): AppUser => ({
  id: row.userId,
  userCode: row.userCode,
  ...splitName(row.fullName),
  email: row.email,
  phone: row.phone ?? '',
  jobTitle: row.jobTitle ?? '',
  roleCode: row.roleCode,
  employeeId: row.employeeId,
  status: row.status as UserStatus,
  twoFactorEnabled: !!row.twoFactorEnabledAt,
});

const FIELD_LABELS: Partial<Record<keyof AppUser, string>> = {
  userCode: 'Mã người dùng',
  lastName: 'Họ và tên đệm',
  firstName: 'Tên',
  email: 'Email',
  phone: 'Điện thoại',
  jobTitle: 'Chức danh',
  employeeId: 'Nhân viên',
};

@Injectable()
export class UsersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<AppUser[]> {
    const rows = await this.db.selectFrom('appUser').selectAll().orderBy('userCode').execute();
    return rows.map(toAppUser);
  }

  private async get(id: string) {
    const row = await this.db.selectFrom('appUser').selectAll().where('userId', '=', id).executeTakeFirst();
    if (!row) throw notFound('Không tìm thấy người dùng.');
    return row;
  }

  private async check(input: AppUserInput, currentId?: string) {
    const code = input.userCode.trim().toUpperCase();
    if (!code) throw badRequest('Mã người dùng không được để trống.');
    const clash = async (column: 'userCode' | 'email' | 'employeeId', value: string) => {
      let query = this.db.selectFrom('appUser').select('userId');
      query = column === 'userCode' ? query.where((eb) => eb(eb.fn('upper', ['userCode']), '=', value)) : column === 'email' ? query.where((eb) => eb(eb.fn('lower', ['email']), '=', value)) : query.where('employeeId', '=', value);
      if (currentId) query = query.where('userId', '<>', currentId);
      return Boolean(await query.executeTakeFirst());
    };
    if (await clash('userCode', code)) throw conflict('Mã người dùng đã tồn tại.');
    if (!input.email.trim()) throw badRequest('Email không được để trống.');
    if (await clash('email', input.email.trim().toLowerCase())) throw conflict('Email này đã có người dùng.');
    if (input.employeeId && (await clash('employeeId', input.employeeId))) throw conflict('Nhân viên này đã có tài khoản.');
    if (!currentId && !input.password) throw badRequest('Chưa đặt mật khẩu.');
    if (input.password && !isStrongPassword(input.password)) throw badRequest(PASSWORD_RULE);
    const role = await this.db.selectFrom('role').select('roleCode').where('roleCode', '=', input.roleCode).executeTakeFirst();
    if (!role) throw badRequest('Vai trò không tồn tại.');
  }

  async create(input: AppUserInput, actor: Actor): Promise<void> {
    await this.check(input);
    const passwordHash = await argon2.hash(input.password!);
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('appUser')
        .values({
          userCode: input.userCode.trim().toUpperCase(),
          email: input.email.trim().toLowerCase(),
          passwordHash,
          fullName: joinName(input.lastName, input.firstName),
          phone: input.phone.trim() || null,
          jobTitle: input.jobTitle.trim() || null,
          employeeId: input.employeeId,
          roleCode: input.roleCode,
          status: input.status,
        })
        .execute();
      await this.audit.record(auditActorOf(actor), { object: 'Người dùng', action: 'add', reference: `Mã người dùng: ${input.userCode.trim().toUpperCase()}` }, trx);
    });
  }

  async update(id: string, input: AppUserInput, actor: Actor): Promise<void> {
    const current = await this.get(id);
    await this.check(input, id);
    // Tự khóa mình thì không còn ai mở lại được.
    if (id === actor.user.id && (input.status !== 1 || input.roleCode !== ADMIN_ROLE)) throw badRequest('Không tự ngừng hoặc đổi vai trò của chính mình.');
    const before = toAppUser(current);
    const after: AppUser = { ...input, id, twoFactorEnabled: before.twoFactorEnabled, userCode: input.userCode.trim().toUpperCase(), lastName: input.lastName.trim(), firstName: input.firstName.trim(), email: input.email.trim().toLowerCase(), phone: input.phone.trim(), jobTitle: input.jobTitle.trim() };
    const lines = [describeChanges(before, after, FIELD_LABELS)];
    if (before.roleCode !== after.roleCode) {
      const names = await this.db.selectFrom('role').select(['roleCode', 'roleName']).where('roleCode', 'in', [before.roleCode, after.roleCode]).execute();
      const nameOf = (code: string) => names.find((n) => n.roleCode === code)?.roleName ?? code;
      lines.push(changed('Vai trò', nameOf(before.roleCode), nameOf(after.roleCode)));
    }
    if (before.status !== after.status) lines.push(changed('Trạng thái', USER_STATUS_LABELS[before.status], USER_STATUS_LABELS[after.status]));
    // Không ghi mật khẩu vào nhật ký, chỉ ghi là đã đặt lại.
    if (input.password) lines.push('Đặt lại mật khẩu.');
    const passwordHash = input.password ? await argon2.hash(input.password) : null;
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('appUser')
        .set({
          userCode: after.userCode,
          email: after.email,
          fullName: joinName(after.lastName, after.firstName),
          phone: after.phone || null,
          jobTitle: after.jobTitle || null,
          employeeId: after.employeeId,
          roleCode: after.roleCode,
          status: after.status,
          ...(passwordHash ? { passwordHash } : {}),
        })
        .where('userId', '=', id)
        .execute();
      // Đặt lại mật khẩu thì mọi phiên đang mở của người đó mất hiệu lực (trừ phiên đang thao tác).
      if (passwordHash) await trx.updateTable('userSession').set({ revokedAt: new Date() }).where('userId', '=', id).where('sessionId', '<>', actor.sessionId).where('revokedAt', 'is', null).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Người dùng', action: 'edit', reference: `Mã người dùng: ${after.userCode}`, detail: lines.filter(Boolean).join('\n') }, trx);
    });
  }
}
