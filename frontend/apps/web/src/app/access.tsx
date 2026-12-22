import { useMemo, type ReactNode } from 'react';
import { ADMIN_ROLE, levelOf, type FunctionKey } from '@foodland/shared';
import { useSession } from '@/features/system/auth';
import {
  AccessScope,
  PermissionsContext,
  usePermissions,
  type Permissions,
} from '@/shared/auth/access';
import { toSlug } from '@/shared/lib/slug';
import { ReadOnlyArea } from '@/shared/ui';
import { DEFAULT_PATH } from './config';
import { accountPage, catalogGroups, catalogPath, navModules, type NavModule } from './nav';

/** 'open': ai cũng vào được. `write`: mục chỉ để ghi dữ liệu nên cần "Toàn quyền". */
type Requirement = 'open' | 'admin' | { fns: FunctionKey[]; write?: boolean };

const view = (...fns: FunctionKey[]): Requirement => ({ fns });
const write = (...fns: FunctionKey[]): Requirement => ({ fns, write: true });

const PAGES: Record<string, Requirement> = {
  '/ban-hang/bao-gia': view('quotations'),
  '/ban-hang/don-dat-hang': view('salesOrders'),
  '/ban-hang/ban-hang': view('salesVouchers'),
  '/ban-hang/xuat-hoa-don': view('salesVouchers'),
  '/ban-hang/tra-lai-hang-ban': view('salesReturns'),
  '/ban-hang/cong-no': view('receivables'),
  '/ban-hang/bao-cao': view('receivables'),
  '/bao-cao': view('cash', 'bank', 'receivables', 'payables', 'stock', 'tools'),
  '/ban-hang/thu-tien-khach-hang': write('cash', 'bank'),
  '/ban-hang/thu-tien-khach-hang-hang-loat': write('cash', 'bank'),
  '/ban-hang/doanh-thu-nhan-truoc': write('receivables'),
  '/ban-hang/doi-tru-chung-tu': write('receivables'),
  '/ban-hang/doi-tru-chung-tu-nhieu-doi-tuong': write('receivables'),
  '/ban-hang/bo-doi-tru': write('receivables'),
  '/ban-hang/bu-tru-cong-no': write('receivables'),
  '/ban-hang/dot-thu-no': write('receivables'),
  '/mua-hang/don-mua-hang': view('purchaseOrders'),
  '/mua-hang/mua-hang-hoa-dich-vu': view('purchaseVouchers'),
  '/mua-hang/tra-lai-hang-mua': view('purchaseReturns'),
  '/mua-hang/cong-no': view('payables'),
  '/mua-hang/bao-cao': view('payables'),
  '/mua-hang/tra-tien-nha-cung-cap': write('cash', 'bank'),
  '/mua-hang/doi-tru-chung-tu': write('payables'),
  '/mua-hang/doi-tru-chung-tu-nhieu-doi-tuong': write('payables'),
  '/mua-hang/bo-doi-tru': write('payables'),
  '/mua-hang/bu-tru-cong-no': write('payables'),
  '/kho/ton-kho': view('stock'),
  '/kho/bao-cao': view('stock'),
  '/kho/nhap-xuat-kho': view('stockVouchers'),
  '/kho/chuyen-kho': view('stockVouchers'),
  '/kho/cho-hang-ve': view('waiting'),
  '/kho/kiem-ke': view('stockCounts'),
  '/kho/danh-sach-kho': view('warehouses'),
  '/kho/tinh-gia-xuat-kho': write('stockVouchers'),
  '/so-du-ban-dau': view('openingBalances'),
  // Tổng quan còn lọc từng khung theo quyền. Bán hàng, mua hàng, thủ kho vẫn không thấy Bàn làm việc.
  '/ban-lam-viec/tong-quan': view('salesAnalytics', 'cash', 'bank'),
  '/ban-lam-viec/thong-bao': view('salesAnalytics', 'cash', 'bank'),
  '/ban-lam-viec/thong-ke-ban-hang': view('salesAnalytics'),
  '/ban-lam-viec/phan-tich-tai-chinh': view(
    'salesAnalytics',
    'cash',
    'bank',
    'receivables',
    'payables',
    'stock',
  ),
  '/ban-lam-viec/nhan-vien-ban-hang': view('staffAnalytics'),
  '/giao-nhan/giam-sat': view('delivery'),
  '/giao-nhan/ban-do': view('delivery'),
  // Vai trò Vận chuyển chỉ có quyền 'driver': vào được đúng tab này, backend chỉ trả đơn được gán cho họ.
  '/giao-nhan/nguoi-giao': view('delivery', 'driver'),
  '/giao-nhan/don-di': view('delivery'),
  '/giao-nhan/hang-ve': view('delivery'),
};

/** Menu trái của Quỹ, Ngân hàng, CCDC: tab để xem, mục bên trái là lập chứng từ. */
const MODULE_FUNCTIONS: Record<string, FunctionKey> = {
  quy: 'cash',
  'ngan-hang': 'bank',
  'cong-cu-dung-cu': 'tools',
};

const CATALOG: Record<string, FunctionKey[]> = {
  'Khách hàng': ['customers'],
  'Nhà cung cấp': ['vendors'],
  'Nhóm khách hàng, nhà cung cấp': ['customers', 'vendors'],
  'Nhân viên': ['employees'],
  'Cơ cấu tổ chức': ['employees'],
  'Ký hiệu chấm công': ['employees'],
  'Biểu tính thuế thu nhập': ['employees'],
  'Vật tư hàng hóa': ['items'],
  'Nhóm vật tư, hàng hóa, dịch vụ': ['items'],
  'Đơn vị tính': ['items'],
};

for (const group of catalogGroups) {
  for (const label of group.items.length ? group.items : [group.label]) {
    PAGES[catalogPath(label)] = view(...(CATALOG[label] ?? ['accounting']));
  }
}
for (const module of navModules) {
  const fn = MODULE_FUNCTIONS[module.key];
  if (!fn) continue;
  for (const tab of module.tabs) PAGES[tab.path] = view(fn);
  for (const action of module.actions) PAGES[action.path] = write(fn);
}

const HOME_PATHS = [
  DEFAULT_PATH,
  '/ban-hang/bao-gia',
  '/kho/ton-kho',
  '/quy/thu-chi-tien',
  '/danh-muc/nhan-vien',
];

export function requirementOf(path: string): Requirement {
  if (path.startsWith(`/${toSlug('Hệ thống')}/`)) return 'admin';
  return PAGES[path] ?? 'open';
}

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const role = session?.role;
  const value = useMemo<Permissions>(
    () => ({
      levelOf: (fn) => (role ? levelOf(role, fn) : 'none'),
      viewPersonal: role?.viewPersonal ?? false,
      canPost: role?.canPost ?? false,
      isAdmin: role?.code === ADMIN_ROLE,
      roleCode: role?.code ?? '',
    }),
    [role],
  );
  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

/** Tài khoản chỉ có quyền `driver` (vai trò Vận chuyển): dùng khung riêng cho điện thoại, chỉ trang Người giao. */
export function useIsDriverOnly(): boolean {
  const { levelOf } = usePermissions();
  return levelOf('delivery') === 'none' && levelOf('driver') !== 'none';
}

/** Người đang đăng nhập thấy được trang, mục menu, module nào. */
export function useNavAccess() {
  const permissions = usePermissions();
  return useMemo(() => {
    const canSee = (path: string) => {
      const need = requirementOf(path);
      if (need === 'open') return true;
      if (need === 'admin') return permissions.isAdmin;
      return need.fns.some((fn) =>
        need.write ? permissions.levelOf(fn) === 'full' : permissions.levelOf(fn) !== 'none',
      );
    };
    const isReadOnly = (path: string) => {
      const need = requirementOf(path);
      return typeof need === 'object' && !need.fns.some((fn) => permissions.levelOf(fn) === 'full');
    };
    /** Module chỉ hiện khi vào được ít nhất một mục cần quyền (hoặc module không có mục nào cần quyền). */
    const canSeeModule = (module: NavModule) => {
      const gated = [...module.tabs, ...module.actions].filter(
        (entry) => requirementOf(entry.path) !== 'open',
      );
      return gated.length === 0 || gated.some((entry) => canSee(entry.path));
    };
    /** Trang mở khi vào '/': ưu tiên trang chính mình được làm, không có thì trang đầu tiên được xem. */
    const homePath = () => {
      const candidates = [
        ...HOME_PATHS,
        ...navModules.flatMap((m) => m.tabs.map((t) => t.path)),
        ...Object.keys(PAGES),
      ];
      const gated = candidates.filter((path) => requirementOf(path) !== 'open' && canSee(path));
      return gated.find((path) => !isReadOnly(path)) ?? gated[0] ?? accountPage.path;
    };
    return { canSee, isReadOnly, canSeeModule, homePath };
  }, [permissions]);
}

export function PageAccess({ path, children }: { path: string; children: ReactNode }) {
  const { canSee, isReadOnly } = useNavAccess();
  if (!canSee(path)) {
    return (
      <div className="placeholder">
        <p>Bạn không có quyền xem trang này.</p>
      </div>
    );
  }
  return (
    <AccessScope key={path} readOnly={isReadOnly(path)}>
      <ReadOnlyArea>{children}</ReadOnlyArea>
    </AccessScope>
  );
}
