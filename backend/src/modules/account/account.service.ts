import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { sql } from 'kysely';
import { z } from 'zod';
import { ACTIVITY_LABELS, isStrongPassword, PASSWORD_RULE, type ActivityAction, type ActivityEntry, type LogPage, type LogQuery, type LoginDevice, type ProfileGender, type UserProfile } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { joinName, splitName } from '../users/users.service';

const str = (max = 255) => z.string().trim().max(max).default('');
export const profileSchema = z.object({
  lastName: str(200),
  firstName: z.string().trim().min(1, 'Tên không được để trống.').max(50),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  gender: z.enum(['male', 'female', 'other']).default('other'),
  otherPhone: str(50),
  otherEmail: str(255),
  address: str(500),
  postalCode: str(20),
});
export type ProfileBody = z.infer<typeof profileSchema>;

/** [GIẢ ĐỊNH] Ảnh đại diện lưu thẳng data URL trong hồ sơ, tối đa khoảng 500 KB. */
export const avatarSchema = z.object({ avatar: z.string().max(700_000, 'Ảnh đại diện quá lớn.').regex(/^(data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+)?$/, 'Ảnh đại diện không hợp lệ.') });
export const loginFieldSchema = z.object({ field: z.enum(['phone', 'email']), value: z.string().trim().min(1, 'Thông tin đăng nhập không được để trống.').max(255) });
export const passwordSchema = z.object({ current: z.string().min(1, 'Nhập mật khẩu hiện tại.'), next: z.string().max(200), confirm: z.string().max(200) });
export const logQuerySchema = z.object({
  search: z.string().default(''),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});

type Extra = Partial<Pick<UserProfile, 'avatar' | 'birthDate' | 'gender' | 'otherPhone' | 'otherEmail' | 'address' | 'postalCode' | 'phoneVerified' | 'emailVerified'>>;

/** Nhật ký ghi hành động là `edit` kèm câu mô tả; câu mô tả cho biết đó là việc gì của tài khoản. */
const ACCOUNT_DETAILS = new Map<string, ActivityAction>((['password', 'two-factor-on', 'two-factor-off'] as const).map((a) => [ACTIVITY_LABELS[a], a]));
const PASSWORD_DETAIL = ACTIVITY_LABELS.password;

/** Hồ sơ, thiết bị, nhật ký đăng nhập của chính người đang đăng nhập. */
@Injectable()
export class AccountService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async user(actor: Actor) {
    const row = await this.db.selectFrom('appUser').innerJoin('role', 'role.roleCode', 'appUser.roleCode').selectAll('appUser').select('role.roleName').where('userId', '=', actor.user.id).executeTakeFirst();
    if (!row) throw notFound('Không tìm thấy người dùng.');
    return { ...row, extra: (row.profile ?? {}) as Extra };
  }

  async get(actor: Actor): Promise<UserProfile> {
    const u = await this.user(actor);
    const e = u.extra;
    return {
      userCode: u.userCode, roleCode: u.roleCode, roleName: u.roleName, jobTitle: u.jobTitle ?? '', ...splitName(u.fullName),
      avatar: e.avatar ?? '', birthDate: e.birthDate ?? null, gender: (e.gender ?? 'other') as ProfileGender,
      phone: u.phone ?? '', phoneVerified: e.phoneVerified ?? false, email: u.email, emailVerified: e.emailVerified ?? false,
      otherPhone: e.otherPhone ?? '', otherEmail: e.otherEmail ?? '', address: e.address ?? '', postalCode: e.postalCode ?? '',
      twoFactorEnabled: !!u.twoFactorEnabledAt,
    };
  }

  private async write(actor: Actor, values: Record<string, unknown>, extra: Extra, detail: string) {
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('appUser').set({ ...values, profile: sql`profile || ${JSON.stringify(extra)}::jsonb` }).where('userId', '=', actor.user.id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Tài khoản cá nhân', action: 'edit', reference: `Mã người dùng: ${actor.user.userCode}`, detail }, trx);
    });
  }

  async save({ lastName, firstName, ...extra }: ProfileBody, actor: Actor) {
    await this.write(actor, { fullName: joinName(lastName, firstName) }, extra, 'Sửa hồ sơ.');
  }

  async saveAvatar(avatar: string, actor: Actor) {
    await this.write(actor, {}, { avatar }, 'Đổi ảnh đại diện.');
  }

  async changeLogin({ field, value }: z.infer<typeof loginFieldSchema>, actor: Actor) {
    const u = await this.user(actor);
    const next = field === 'email' ? value.toLowerCase() : value;
    if (next === (field === 'email' ? u.email : (u.phone ?? ''))) return;
    if (field === 'email') {
      // Mã 2 yếu tố gửi về email này: đổi email khi đang bật thì người chiếm được phiên sẽ nhận mã thay chủ tài khoản.
      if (u.twoFactorEnabledAt) throw badRequest('Hãy tắt xác thực 2 yếu tố trước khi đổi email đăng nhập.');
      if (!z.email().safeParse(next).success) throw badRequest('Email không đúng định dạng.');
      const clash = await this.db.selectFrom('appUser').select('userId').where((eb) => eb(eb.fn('lower', ['email']), '=', next)).where('userId', '<>', actor.user.id).executeTakeFirst();
      if (clash) throw conflict('Email này đã có người dùng.');
    }
    // Giá trị mới chưa được xác thực: hệ thống chưa gửi mã xác thực.
    await this.write(actor, { [field]: next }, field === 'email' ? { emailVerified: false } : { phoneVerified: false }, `Đổi ${field === 'email' ? 'email' : 'số điện thoại'} đăng nhập.`);
  }

  async changePassword({ current, next, confirm }: z.infer<typeof passwordSchema>, actor: Actor) {
    const u = await this.user(actor);
    if (!(await argon2.verify(u.passwordHash, current).catch(() => false))) throw badRequest('Mật khẩu hiện tại không đúng.');
    if (!isStrongPassword(next)) throw badRequest(PASSWORD_RULE);
    if (next === current) throw badRequest('Mật khẩu mới phải khác mật khẩu hiện tại.');
    if (next !== confirm) throw badRequest('Xác nhận mật khẩu mới không khớp.');
    const passwordHash = await argon2.hash(next);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('appUser').set({ passwordHash }).where('userId', '=', actor.user.id).execute();
      // Đổi mật khẩu thì các máy đã được nhớ phải nhập mã lại.
      await trx.deleteFrom('trustedDevice').where('userId', '=', actor.user.id).execute();
      // Các thiết bị khác phải đăng nhập lại bằng mật khẩu mới.
      await trx.updateTable('userSession').set({ revokedAt: new Date() }).where('userId', '=', actor.user.id).where('sessionId', '<>', actor.sessionId).where('revokedAt', 'is', null).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Hệ thống', action: 'edit', detail: PASSWORD_DETAIL }, trx);
    });
  }

  /** Thiết bị còn đăng nhập (phiên chưa đăng xuất, chưa hết hạn). */
  async devices(q: LogQuery, actor: Actor): Promise<LogPage<LoginDevice>> {
    const rows = await this.db.selectFrom('userSession').selectAll().where('userId', '=', actor.user.id).where('revokedAt', 'is', null).where('expiresAt', '>', new Date()).orderBy('createdAt', 'desc').execute();
    const all: LoginDevice[] = rows.map((r) => ({ id: r.sessionId, os: r.os ?? '', computer: r.computer ?? '', ip: r.ip ?? '', lastLoginAt: r.createdAt.toISOString(), current: r.sessionId === actor.sessionId }));
    return page(all, q, (d) => d.lastLoginAt, (d) => `${d.os} ${d.computer} ${d.ip}`);
  }

  async logoutDevices(ids: string[], actor: Actor) {
    const targets = ids.filter((id) => id !== actor.sessionId && /^[0-9a-f-]{36}$/.test(id));
    if (targets.length === 0) return;
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('userSession').set({ revokedAt: new Date() }).where('userId', '=', actor.user.id).where('sessionId', 'in', targets).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Hệ thống', action: 'logout', detail: `Đăng xuất ${targets.length} thiết bị khác.` }, trx);
    });
  }

  async activities(q: LogQuery, actor: Actor): Promise<LogPage<ActivityEntry>> {
    const rows = await this.db.selectFrom('auditLog').selectAll().where('userId', '=', actor.user.id).where('object', '=', 'Hệ thống').orderBy('occurredAt', 'desc').orderBy('auditId', 'desc').limit(2000).execute();
    const all: ActivityEntry[] = rows.map((r) => {
      const [software = '', os = ''] = (r.computer ?? '').split(' · ');
      const action: ActivityAction = ACCOUNT_DETAILS.get(r.detail ?? '') ?? (r.action as ActivityAction);
      return { id: r.auditId, at: r.occurredAt.toISOString(), action, software, os, computer: software, ip: r.ip ?? '' };
    });
    return page(all, q, (a) => a.at, (a) => `${a.os} ${a.computer} ${a.ip} ${ACTIVITY_LABELS[a.action]}`);
  }
}

/** Lọc theo khoảng ngày (giờ máy chủ) và chữ tìm, rồi cắt trang. */
function page<T>(rows: T[], q: LogQuery, timeOf: (row: T) => string, textOf: (row: T) => string): LogPage<T> {
  const search = q.search.trim().toLocaleLowerCase('vi');
  const day = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const found = rows.filter((r) => (!q.from || day(timeOf(r)) >= q.from) && (!q.to || day(timeOf(r)) <= q.to) && (!search || textOf(r).toLocaleLowerCase('vi').includes(search)));
  const start = (q.page - 1) * q.pageSize;
  return { items: found.slice(start, start + q.pageSize), total: found.length };
}
