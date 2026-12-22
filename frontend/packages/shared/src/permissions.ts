/** Phân quyền theo vai trò: mỗi chức năng có một mức. ADMIN tự sửa vai trò và tạo vai trò mới. */
export type PermissionLevel = 'none' | 'view' | 'full';
export const LEVEL_LABELS: Record<PermissionLevel, string> = { none: 'Không', view: 'Xem', full: 'Toàn quyền' };

export const FUNCTION_GROUPS = [
  {
    label: 'Bán hàng',
    items: [
      { key: 'quotations', label: 'Báo giá' },
      { key: 'salesOrders', label: 'Đơn đặt hàng' },
      { key: 'salesVouchers', label: 'Chứng từ bán hàng' },
      { key: 'salesReturns', label: 'Trả lại hàng bán' },
      { key: 'receivables', label: 'Công nợ phải thu' },
    ],
  },
  {
    label: 'Mua hàng',
    items: [
      { key: 'purchaseOrders', label: 'Đơn mua hàng' },
      { key: 'purchaseVouchers', label: 'Chứng từ mua hàng' },
      { key: 'purchaseReturns', label: 'Trả lại hàng mua' },
      { key: 'payables', label: 'Công nợ phải trả' },
    ],
  },
  {
    label: 'Kho',
    items: [
      { key: 'stock', label: 'Tồn kho, tồn đầu kỳ' },
      { key: 'stockVouchers', label: 'Nhập, xuất kho' },
      { key: 'waiting', label: 'Chờ hàng về' },
      { key: 'stockCounts', label: 'Kiểm kê kho' },
      { key: 'warehouses', label: 'Danh sách kho' },
    ],
  },
  {
    label: 'Giao nhận',
    items: [
      { key: 'delivery', label: 'Theo dõi giao nhận, xác nhận giao hàng' },
      { key: 'driver', label: 'Người giao: chỉ trang Người giao, đơn được gán cho mình' },
    ],
  },
  {
    label: 'Thống kê',
    items: [
      { key: 'salesAnalytics', label: 'Thống kê bán hàng (marketing, thị trường)' },
      { key: 'staffAnalytics', label: 'Phân tích nhân viên bán hàng (ban giám đốc)' },
    ],
  },
  {
    label: 'Tiền và kế toán',
    items: [
      { key: 'cash', label: 'Quỹ' },
      { key: 'bank', label: 'Ngân hàng' },
      { key: 'tools', label: 'Công cụ dụng cụ' },
      { key: 'openingBalances', label: 'Nhập số dư ban đầu' },
      { key: 'accounting', label: 'Danh mục tài khoản và danh mục khác' },
    ],
  },
  {
    label: 'Danh mục chung',
    items: [
      { key: 'customers', label: 'Khách hàng' },
      { key: 'vendors', label: 'Nhà cung cấp' },
      { key: 'items', label: 'Vật tư hàng hóa' },
      { key: 'employees', label: 'Nhân viên, cơ cấu tổ chức' },
    ],
  },
] as const;

export type FunctionKey = (typeof FUNCTION_GROUPS)[number]['items'][number]['key'];
export const FUNCTION_KEYS = FUNCTION_GROUPS.flatMap((group) => group.items.map((item) => item.key));

export interface Role {
  code: string;
  name: string;
  levels: Partial<Record<FunctionKey, PermissionLevel>>;
  /** Xem lương, số CMND/CCCD, ngày sinh của nhân viên. */
  viewPersonal: boolean;
  /** Được ghi sổ và bỏ ghi sổ (FSD mục 6: ADMIN và kế toán). */
  canPost: boolean;
}

/** ADMIN luôn toàn quyền, kể cả quản lý người dùng và vai trò. */
export const ADMIN_ROLE = 'ADMIN';

export const levelOf = (role: Role, fn: FunctionKey): PermissionLevel =>
  role.code === ADMIN_ROLE ? 'full' : (role.levels[fn] ?? 'none');
