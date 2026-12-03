import {
  uid,
  type AccountObject,
  type AccountObjectInput,
  type Partner,
  type PartnerRole,
} from '@foodland/shared';
import { ACCOUNT_OBJECTS_SEED } from './catalogSeed';
import { clone, delay } from './delay';
import { purchaseOrdersDb } from './purchaseOrdersDb';

/** Dữ liệu giả trong bộ nhớ, mô phỏng backend. Tải lại trang là về dữ liệu mẫu. */
let objects: AccountObject[] = clone(ACCOUNT_OBJECTS_SEED);

const CODE_PREFIX: Record<PartnerRole, string> = { customer: 'KH', vendor: 'NCC' };

function assertValid(input: AccountObjectInput, exceptId?: string) {
  if (objects.some((o) => o.id !== exceptId && o.code.toLowerCase() === input.code.toLowerCase())) {
    throw new Error(`Mã "${input.code}" đã tồn tại.`);
  }
  // FSD: ít nhất một vai trò.
  if (!input.isCustomer && !input.isVendor) {
    throw new Error('Đối tượng phải là khách hàng hoặc nhà cung cấp.');
  }
}

export const accountObjectsDb = {
  async list(): Promise<AccountObject[]> {
    await delay(80);
    return clone(objects);
  },

  async create(input: AccountObjectInput): Promise<AccountObject> {
    await delay();
    assertValid(input);
    const created: AccountObject = { ...input, id: `ao-${uid()}` };
    objects = [...objects, created];
    return clone(created);
  },

  async update(id: string, input: AccountObjectInput): Promise<AccountObject> {
    await delay();
    if (!objects.some((o) => o.id === id)) throw new Error('Không tìm thấy đối tượng.');
    assertValid(input, id);
    // [GIẢ ĐỊNH] Đã có đơn mua thì không bỏ được vai trò nhà cung cấp.
    if (!input.isVendor && purchaseOrdersDb.hasSupplier(id)) {
      throw new Error('Đối tượng đã có đơn mua hàng, không bỏ được vai trò Nhà cung cấp.');
    }
    const updated: AccountObject = { ...input, id };
    objects = objects.map((o) => (o.id === id ? updated : o));
    return clone(updated);
  },

  /** Xóa ở một danh mục: đối tượng có cả hai vai trò thì chỉ bỏ vai trò đó, bên kia vẫn còn. */
  async remove(id: string, role: PartnerRole): Promise<void> {
    await delay();
    const current = objects.find((o) => o.id === id);
    if (!current) throw new Error('Không tìm thấy đối tượng.');
    // FSD: đối tượng đã phát sinh chứng từ thì không xóa, chỉ ngừng theo dõi.
    if (role === 'vendor' && purchaseOrdersDb.hasSupplier(id)) {
      throw new Error('Đối tượng đã phát sinh chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
    }
    const keepsOtherRole = role === 'customer' ? current.isVendor : current.isCustomer;
    if (!keepsOtherRole) {
      objects = objects.filter((o) => o.id !== id);
      return;
    }
    const patch = role === 'customer' ? { isCustomer: false } : { isVendor: false };
    objects = objects.map((o) => (o.id === id ? { ...o, ...patch } : o));
  },

  /** Đối tượng để chọn vào nhóm. */
  async listPartners(): Promise<Partner[]> {
    await delay(60);
    return objects.map(({ id, code, name, address, taxCode, phone, groupCodes }) => ({
      id,
      code,
      name,
      address,
      taxCode,
      phone,
      groupCodes: [...groupCodes],
    }));
  },

  hasGroupMember(groupCode: string): boolean {
    return objects.some((o) => o.groupCodes.includes(groupCode));
  },

  /** Đặt lại thành viên của một nhóm; `oldCode` khác `newCode` khi nhóm được đổi mã. */
  setGroupMembers(oldCode: string, newCode: string, memberIds: string[]): void {
    objects = objects.map((o) => {
      const rest = o.groupCodes.filter((c) => c !== oldCode && c !== newCode);
      return { ...o, groupCodes: memberIds.includes(o.id) ? [...rest, newCode] : rest };
    });
  },

  /** [GIẢ ĐỊNH] Mã tự sinh: KH hoặc NCC + số tiếp theo; người dùng sửa tay được. */
  async nextCode(role: PartnerRole): Promise<string> {
    await delay(60);
    const pattern = new RegExp(`^${CODE_PREFIX[role]}(\\d+)$`);
    let max = 0;
    for (const o of objects) {
      const match = pattern.exec(o.code);
      if (match) max = Math.max(max, Number(match[1]));
    }
    return `${CODE_PREFIX[role]}${String(max + 1).padStart(3, '0')}`;
  },
};
