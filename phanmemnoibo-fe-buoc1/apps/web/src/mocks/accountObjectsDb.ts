import {
  ACCOUNT_ROLES,
  otherRolesOf,
  uid,
  type AccountObject,
  type AccountObjectInput,
  type AccountRole,
  type Partner,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { ACCOUNT_OBJECTS_SEED } from './catalogSeed';
import { clone, delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { openingStore, openingUsesEmployee } from './openingStore';
import { purchaseOrdersDb } from './purchaseOrdersDb';
import { returnsUseSupplier } from './purchaseReturnStore';
import { receiptsUseObject } from './receiptStore';
import { salesOrdersDb } from './salesOrdersDb';
import { salesReturnsUseCustomer } from './salesReturnStore';
import { salesUseObject } from './salesStore';

/** Dữ liệu giả trong bộ nhớ, mô phỏng backend. Tải lại trang là về dữ liệu mẫu. */
let objects: AccountObject[] = clone(ACCOUNT_OBJECTS_SEED);

const CODE_PREFIX: Record<AccountRole, string> = { customer: 'KH', vendor: 'NCC', employee: 'NV' };

/** Vai trò đã có chứng từ thì không được bỏ hay xóa (FSD). */
function hasDocuments(id: string, role: AccountRole): boolean {
  if (openingStore.partners.some((p) => p.partnerId === id && p.kind === role)) return true;
  if (role === 'employee' && (openingUsesEmployee(id) || inventoryDb.openingLots().some((l) => l.opening!.performerId === id))) return true;
  if (receiptsUseObject(id) || salesUseObject(id)) return true;
  if (role === 'customer') return salesOrdersDb.hasCustomer(id) || salesReturnsUseCustomer(id);
  if (role === 'vendor') return purchaseOrdersDb.hasSupplier(id) || returnsUseSupplier(id);
  if (role === 'employee') return purchaseOrdersDb.hasBuyer(id);
  return false;
}

function assertValid(input: AccountObjectInput, exceptId?: string) {
  if (objects.some((o) => o.id !== exceptId && o.code.toLowerCase() === input.code.toLowerCase())) {
    throw new Error(`Mã "${input.code}" đã tồn tại.`);
  }
  // FSD: ít nhất một vai trò.
  if (!input.isCustomer && !input.isVendor && !input.isEmployee) {
    throw new Error('Đối tượng phải là khách hàng, nhà cung cấp hoặc nhân viên.');
  }
  // SQL v9: số CMND/CCCD là duy nhất.
  if (input.idCardNo && objects.some((o) => o.id !== exceptId && o.idCardNo === input.idCardNo)) {
    throw new Error(`Số CMND "${input.idCardNo}" đã có ở đối tượng khác.`);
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
    const created: AccountObject = { ...input, id: `ao-${uid()}`, createdDate: dayjs().format(ISO_DATE) };
    objects = [...objects, created];
    return clone(created);
  },

  async update(id: string, input: AccountObjectInput): Promise<AccountObject> {
    await delay();
    const current = objects.find((o) => o.id === id);
    if (!current) throw new Error('Không tìm thấy đối tượng.');
    assertValid(input, id);
    // [GIẢ ĐỊNH] Đã có đơn mua thì không bỏ được vai trò đang đứng tên trên đơn.
    if (current.isVendor && !input.isVendor && hasDocuments(id, 'vendor')) {
      throw new Error('Đối tượng đã có đơn mua hàng, không bỏ được vai trò Nhà cung cấp.');
    }
    const updated: AccountObject = { ...input, id, createdDate: current.createdDate };
    objects = objects.map((o) => (o.id === id ? updated : o));
    return clone(updated);
  },

  /** Xóa ở một danh mục: đối tượng còn vai trò khác thì chỉ bỏ vai trò này, danh sách khác vẫn còn. */
  async remove(id: string, role: AccountRole): Promise<void> {
    await delay();
    const current = objects.find((o) => o.id === id);
    if (!current) throw new Error('Không tìm thấy đối tượng.');
    // FSD: đối tượng đã phát sinh chứng từ thì không xóa, chỉ ngừng theo dõi.
    if (hasDocuments(id, role)) {
      throw new Error('Đối tượng đã phát sinh chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
    }
    if (otherRolesOf(current, role).length === 0) {
      objects = objects.filter((o) => o.id !== id);
      return;
    }
    objects = objects.map((o) => (o.id === id ? { ...o, [ACCOUNT_ROLES[role].flag]: false } : o));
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

  hasDepartmentMember(departmentCode: string): boolean {
    return objects.some((o) => o.departmentCode === departmentCode);
  },

  renameDepartment(oldCode: string, newCode: string): void {
    objects = objects.map((o) => (o.departmentCode === oldCode ? { ...o, departmentCode: newCode } : o));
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

  /** [GIẢ ĐỊNH] Mã tự sinh: KH, NCC hoặc NV + số tiếp theo; người dùng sửa tay được. */
  async nextCode(role: AccountRole): Promise<string> {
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
