import { ADMIN_ROLE, FUNCTION_KEYS, type FunctionKey, type PermissionLevel, type Role } from '@foodland/shared';

type Levels = Role['levels'];

const set = (level: PermissionLevel, ...keys: FunctionKey[]): Levels => Object.fromEntries(keys.map((key) => [key, level]));
const everything = set('full', ...FUNCTION_KEYS);

/**
 * Quyền mặc định theo FSD mục 6 và các điều đã chốt sau đó. `[GIẢ ĐỊNH]` bán hàng và mua hàng
 * được xem phần của nhau; ADMIN đổi được trên trang "Vai trò và quyền".
 */
export const roles: Role[] = [
  { code: ADMIN_ROLE, name: 'Quản trị', levels: everything, viewPersonal: true, canPost: true },
  // Xác nhận giao hàng tạm thời do kho làm (09/12/2026), các vai trò khác chỉ xem.
  // `[GIẢ ĐỊNH]` kế toán xem thống kê bán hàng, không xem phân tích từng nhân viên (thiên về nhân sự, KPI).
  { code: 'ACCOUNTANT', name: 'Kế toán', levels: { ...everything, ...set('view', 'delivery', 'salesAnalytics'), ...set('none', 'staffAnalytics') }, viewPersonal: false, canPost: true },
  {
    code: 'WAREHOUSE',
    name: 'Thủ kho',
    viewPersonal: false,
    canPost: false,
    levels: {
      ...set('view', 'customers', 'vendors', 'quotations', 'salesOrders', 'salesVouchers', 'salesReturns', 'purchaseOrders', 'purchaseReturns'),
      ...set('full', 'items', 'purchaseVouchers', 'stock', 'stockVouchers', 'waiting', 'stockCounts', 'warehouses', 'delivery'),
    },
  },
  {
    code: 'SALES',
    name: 'Bán hàng',
    viewPersonal: false,
    canPost: false,
    levels: {
      ...set('view', 'delivery', 'vendors', 'items', 'receivables', 'purchaseOrders', 'purchaseVouchers', 'stock', 'stockVouchers', 'stockCounts', 'warehouses'),
      ...set('full', 'customers', 'quotations', 'salesOrders', 'salesVouchers', 'salesReturns', 'waiting'),
    },
  },
  {
    code: 'PURCHASING',
    name: 'Mua hàng',
    viewPersonal: false,
    canPost: false,
    levels: {
      ...set('view', 'delivery', 'customers', 'items', 'payables', 'salesOrders', 'salesVouchers', 'stock', 'stockVouchers', 'stockCounts', 'warehouses'),
      ...set('full', 'vendors', 'purchaseOrders', 'purchaseVouchers', 'purchaseReturns', 'waiting'),
    },
  },
  // `[GIẢ ĐỊNH]` vai trò mới theo yêu cầu 09/12/2026: marketing và thị trường chỉ xem, không xem phân tích từng nhân viên;
  // ban giám đốc xem tất cả. ADMIN đổi được trên trang "Vai trò và quyền".
  {
    code: 'MARKETING',
    name: 'Marketing',
    viewPersonal: false,
    canPost: false,
    levels: set('view', 'salesAnalytics', 'stock', 'stockVouchers', 'waiting', 'quotations', 'delivery', 'customers', 'items'),
  },
  {
    code: 'MARKET',
    name: 'Thị trường',
    viewPersonal: false,
    canPost: false,
    levels: set('view', 'salesAnalytics', 'stock', 'stockVouchers', 'waiting', 'quotations', 'salesOrders', 'purchaseOrders', 'delivery', 'customers', 'items'),
  },
  {
    code: 'BOARD',
    name: 'Ban giám đốc',
    viewPersonal: false,
    canPost: false,
    levels: set('view', ...FUNCTION_KEYS.filter((key) => key !== 'employees')),
  },
  // Đã chốt 03/12/2026: lương, CCCD, ngày sinh chỉ ADMIN và HR được xem.
  { code: 'HR', name: 'Nhân sự', levels: { ...set('full', 'employees'), ...set('view', 'delivery') }, viewPersonal: true, canPost: false },
];

export const roleOf = (code: string): Role => roles.find((r) => r.code === code) ?? { code, name: code, levels: {}, viewPersonal: false, canPost: false };
