import type { AccountObjectKind } from '@foodland/shared';

export const KIND_TEXT: Record<AccountObjectKind, { noun: string; code: string; name: string }> = {
  customer: { noun: 'khách hàng', code: 'Mã khách hàng', name: 'Tên khách hàng' },
  vendor: { noun: 'nhà cung cấp', code: 'Mã nhà cung cấp', name: 'Tên nhà cung cấp' },
  employee: { noun: 'nhân viên', code: 'Mã nhân viên', name: 'Tên nhân viên' },
};
