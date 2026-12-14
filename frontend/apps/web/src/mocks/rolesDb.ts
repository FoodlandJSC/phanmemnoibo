import { ADMIN_ROLE, FUNCTION_GROUPS, LEVEL_LABELS, levelOf, type FunctionKey, type Role } from '@foodland/shared';
import { changed } from './auditDiff';
import { addAudit } from './auditStore';
import { clone, delay } from './delay';
import { roles } from './roleStore';
import { requireAdmin, users } from './userStore';

let roleSeq = 1;

function assertName(name: string, exceptCode?: string) {
  const key = name.trim().toLocaleLowerCase('vi');
  if (!key) throw new Error('Tên vai trò không được để trống.');
  if (roles.some((r) => r.code !== exceptCode && r.name.toLocaleLowerCase('vi') === key)) throw new Error('Đã có vai trò trùng tên.');
}

const FUNCTIONS = FUNCTION_GROUPS.flatMap((group): readonly { key: FunctionKey; label: string }[] => group.items);
const yesNo = (value: boolean) => (value ? 'Có' : 'Không');

function changesOf(before: Role, after: Role) {
  const lines = FUNCTIONS.filter((f) => levelOf(before, f.key) !== levelOf(after, f.key)).map((f) =>
    changed(f.label, LEVEL_LABELS[levelOf(before, f.key)], LEVEL_LABELS[levelOf(after, f.key)]),
  );
  if (before.name !== after.name) lines.push(changed('Tên vai trò', before.name, after.name));
  if (before.viewPersonal !== after.viewPersonal) lines.push(changed('Xem lương, CMND, ngày sinh', yesNo(before.viewPersonal), yesNo(after.viewPersonal)));
  if (before.canPost !== after.canPost) lines.push(changed('Ghi sổ và bỏ ghi sổ', yesNo(before.canPost), yesNo(after.canPost)));
  return lines.map((line) => `- ${line}`).join('\n');
}

const log = (action: 'add' | 'edit' | 'delete', name: string, detail = '') =>
  addAudit({ object: 'Vai trò và quyền', action, reference: `Vai trò: ${name}`, detail });

export const rolesDb = {
  async list(): Promise<Role[]> {
    await delay(60);
    return clone(roles);
  },
  async create(role: Omit<Role, 'code'>): Promise<Role> {
    await delay();
    requireAdmin();
    assertName(role.name);
    const created = { ...clone(role), name: role.name.trim(), code: `ROLE_${roleSeq++}` };
    roles.push(created);
    log('add', created.name);
    return clone(created);
  },
  async update(code: string, role: Omit<Role, 'code'>) {
    await delay();
    requireAdmin();
    if (code === ADMIN_ROLE) throw new Error('Vai trò Quản trị luôn toàn quyền, không sửa được.');
    assertName(role.name, code);
    const index = roles.findIndex((r) => r.code === code);
    if (index < 0) throw new Error('Không tìm thấy vai trò.');
    const before = roles[index]!;
    roles[index] = { ...clone(role), name: role.name.trim(), code };
    log('edit', roles[index]!.name, changesOf(before, roles[index]!));
  },
  async remove(code: string) {
    await delay();
    requireAdmin();
    if (code === ADMIN_ROLE) throw new Error('Không xóa được vai trò Quản trị.');
    if (users.some((u) => u.profile.roleCode === code)) throw new Error('Vai trò đang có người dùng, hãy đổi vai trò của họ trước.');
    const [removed] = roles.splice(roles.findIndex((r) => r.code === code), 1);
    if (removed) log('delete', removed.name);
  },
};
