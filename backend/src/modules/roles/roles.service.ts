import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { ADMIN_ROLE, FUNCTION_GROUPS, LEVEL_LABELS, levelOf, type FunctionKey, type Role } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { toRole } from './role.mapper';

export type RoleInput = Omit<Role, 'code'>;

const FUNCTIONS = FUNCTION_GROUPS.flatMap((group): readonly { key: FunctionKey; label: string }[] => group.items);
const yesNo = (value: boolean) => (value ? 'Có' : 'Không');

function changesOf(before: Role, after: Role) {
  const lines = FUNCTIONS.filter((f) => levelOf(before, f.key) !== levelOf(after, f.key)).map((f) => changed(f.label, LEVEL_LABELS[levelOf(before, f.key)], LEVEL_LABELS[levelOf(after, f.key)]));
  if (before.name !== after.name) lines.push(changed('Tên vai trò', before.name, after.name));
  if (before.viewPersonal !== after.viewPersonal) lines.push(changed('Xem lương, CMND, ngày sinh', yesNo(before.viewPersonal), yesNo(after.viewPersonal)));
  if (before.canPost !== after.canPost) lines.push(changed('Ghi sổ và bỏ ghi sổ', yesNo(before.canPost), yesNo(after.canPost)));
  return lines.map((line) => `- ${line}`).join('\n');
}

@Injectable()
export class RolesService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<Role[]> {
    const rows = await this.db.selectFrom('role').selectAll().orderBy('roleName').execute();
    return rows.map(toRole);
  }

  private async get(code: string): Promise<Role> {
    const row = await this.db.selectFrom('role').selectAll().where('roleCode', '=', code).executeTakeFirst();
    if (!row) throw notFound('Không tìm thấy vai trò.');
    return toRole(row);
  }

  private async assertName(name: string, exceptCode?: string) {
    const key = name.trim();
    if (!key) throw badRequest('Tên vai trò không được để trống.');
    let query = this.db.selectFrom('role').select('roleCode').where((eb) => eb(eb.fn('lower', ['roleName']), '=', key.toLocaleLowerCase('vi')));
    if (exceptCode) query = query.where('roleCode', '<>', exceptCode);
    if (await query.executeTakeFirst()) throw conflict('Đã có vai trò trùng tên.');
  }

  async create(input: RoleInput, actor: Actor): Promise<Role> {
    await this.assertName(input.name);
    return this.db.transaction().execute(async (trx) => {
      // Mã ROLE_n kế tiếp; khóa bảng ngắn hạn để hai người tạo cùng lúc không trùng mã.
      await sql`LOCK TABLE role IN SHARE ROW EXCLUSIVE MODE`.execute(trx);
      const codes = await trx.selectFrom('role').select('roleCode').execute();
      const next = Math.max(0, ...codes.map((c) => Number(/^ROLE_(\d+)$/.exec(c.roleCode)?.[1] ?? 0))) + 1;
      const code = `ROLE_${next}`;
      await trx
        .insertInto('role')
        .values({ roleCode: code, roleName: input.name.trim(), permissions: JSON.stringify(input.levels), canViewHr: input.viewPersonal, canPost: input.canPost })
        .execute();
      await this.audit.record(auditActorOf(actor), { object: 'Vai trò và quyền', action: 'add', reference: `Vai trò: ${input.name.trim()}` }, trx);
      return { ...input, name: input.name.trim(), code };
    });
  }

  async update(code: string, input: RoleInput, actor: Actor): Promise<void> {
    if (code === ADMIN_ROLE) throw badRequest('Vai trò Quản trị luôn toàn quyền, không sửa được.');
    const before = await this.get(code);
    await this.assertName(input.name, code);
    const after: Role = { ...input, name: input.name.trim(), code };
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('role').set({ roleName: after.name, permissions: JSON.stringify(after.levels), canViewHr: after.viewPersonal, canPost: after.canPost }).where('roleCode', '=', code).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Vai trò và quyền', action: 'edit', reference: `Vai trò: ${after.name}`, detail: changesOf(before, after) }, trx);
    });
  }

  async remove(code: string, actor: Actor): Promise<void> {
    if (code === ADMIN_ROLE) throw badRequest('Không xóa được vai trò Quản trị.');
    const role = await this.get(code);
    const used = await this.db.selectFrom('appUser').select('userId').where('roleCode', '=', code).limit(1).executeTakeFirst();
    if (used) throw conflict('Vai trò đang có người dùng, hãy đổi vai trò của họ trước.');
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('role').where('roleCode', '=', code).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Vai trò và quyền', action: 'delete', reference: `Vai trò: ${role.name}` }, trx);
    });
  }
}
