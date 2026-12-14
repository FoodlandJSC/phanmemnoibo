import type { PartnerRole } from '@foodland/shared';

/** Những chỗ khác nhau giữa danh mục Khách hàng và Nhà cung cấp. */
export const ROLE_CONFIG = {
  customer: {
    title: 'Khách hàng',
    noun: 'khách hàng',
    flag: 'isCustomer',
    otherRole: 'vendor',
    employeeField: 'salesPersonId',
    employeeLabel: 'NV bán hàng',
    exportName: 'khach-hang',
  },
  vendor: {
    title: 'Nhà cung cấp',
    noun: 'nhà cung cấp',
    flag: 'isVendor',
    otherRole: 'customer',
    employeeField: 'buyerId',
    employeeLabel: 'NV mua hàng',
    exportName: 'nha-cung-cap',
  },
} as const satisfies Record<PartnerRole, object>;
