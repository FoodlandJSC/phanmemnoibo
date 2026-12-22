import type { ReactNode } from 'react';
import {
  BankOutlined,
  CarOutlined,
  DashboardOutlined,
  DollarOutlined,
  InboxOutlined,
  ShoppingCartOutlined,
  ToolOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { CashMethod } from '@foodland/shared';
import type { CashDialogKey } from '@/features/cash/cash-vouchers';
import { toSlug } from '@/shared/lib/slug';

/**
 * Cấu hình điều hướng, lấy theo tài liệu "Phân tích yêu cầu phần mềm" (20/11/2026).
 * Các mục ghi "Chưa sử dụng" trong tài liệu KHÔNG đưa vào (không phát triển ở giai đoạn đầu).
 * Mục "Công nợ" của Bàn làm việc (MISA không xem được) cũng chưa đưa vào, chờ xác nhận.
 */

export interface NavLeaf {
  path: string;
  label: string;
  /** Có thì mục này chỉ mở hộp thoại trên trang đang đứng (không đổi trang, không đổi lưới phía sau); `path` chỉ làm khóa. */
  dialog?: ActionDialogKey;
  /** Phương thức mặc định của hộp mở từ mục này (menu trái Ngân hàng mở hộp ở chế độ tiền gửi). */
  method?: CashMethod;
}

/** Hộp thoại mở từ menu trái: các hộp thu, chi tiền, Kiểm kê quỹ, Ghi tăng CCDC. */
export type ActionDialogKey =
  | CashDialogKey
  | 'cash-count'
  | 'tool-increase'
  | 'tool-increase-bulk'
  | 'tool-opening'
  | 'tool-allocation'
  | 'tool-decrease'
  | 'tool-stocktake';

export interface NavModule {
  key: string;
  label: string;
  icon: ReactNode;
  basePath: string;
  /** Tab ngang trong module. */
  tabs: NavLeaf[];
  /** Menu con bên trái (action sidebar) của module. */
  actions: NavLeaf[];
}

const leaf = (base: string, slug: string, label: string): NavLeaf => ({
  path: `${base}/${slug}`,
  label,
});
const dialogLeaf = (
  base: string,
  slug: string,
  label: string,
  dialog: ActionDialogKey,
  method?: CashMethod,
): NavLeaf => ({
  ...leaf(base, slug, label),
  dialog,
  ...(method ? { method } : {}),
});

export const navModules: NavModule[] = [
  {
    key: 'ban-lam-viec',
    label: 'Bàn làm việc',
    icon: <DashboardOutlined />,
    basePath: '/ban-lam-viec',
    tabs: [
      // MISA có thêm tab Doanh thu, Lãi lỗ, Công nợ, Tồn kho: đã gộp vào Tổng quan vì trùng.
      leaf('/ban-lam-viec', 'tong-quan', 'Tổng quan'),
      leaf('/ban-lam-viec', 'thong-ke-ban-hang', 'Thống kê bán hàng'),
      leaf('/ban-lam-viec', 'phan-tich-tai-chinh', 'Phân tích tài chính'),
      leaf('/ban-lam-viec', 'nhan-vien-ban-hang', 'Nhân viên bán hàng'),
      leaf('/ban-lam-viec', 'thong-bao', 'Thông báo'),
    ],
    actions: [],
  },
  {
    key: 'quy',
    label: 'Quỹ',
    icon: <WalletOutlined />,
    basePath: '/quy',
    tabs: [
      leaf('/quy', 'thu-chi-tien', 'Thu/chi tiền'),
      leaf('/quy', 'kiem-ke', 'Kiểm kê'),
      leaf('/quy', 'bao-cao', 'Báo cáo'),
    ],
    // Menu trái theo ảnh MISA 07/12/2026. Trả lương chưa đưa vào (MISA đang không dùng Tiền lương).
    // Tab "Dự báo dòng tiền", "Quy trình" của MISA cũng chưa đưa vào.
    actions: [
      dialogLeaf('/quy', 'thu-tien', 'Thu tiền', 'receipt'),
      dialogLeaf('/quy', 'thu-tien-khach-hang', 'Thu tiền khách hàng', 'collect'),
      dialogLeaf(
        '/quy',
        'thu-tien-khach-hang-hang-loat',
        'Thu tiền khách hàng hàng loạt',
        'collect-batch',
      ),
      dialogLeaf('/quy', 'chi-tien', 'Chi tiền', 'payment'),
      dialogLeaf('/quy', 'tra-tien-nha-cung-cap', 'Trả tiền nhà cung cấp', 'pay'),
      dialogLeaf('/quy', 'nop-thue', 'Nộp thuế', 'tax'),
      dialogLeaf('/quy', 'nop-bao-hiem', 'Nộp bảo hiểm', 'insurance'),
      dialogLeaf('/quy', 'kiem-ke-quy', 'Kiểm kê', 'cash-count'),
    ],
  },
  {
    key: 'ngan-hang',
    label: 'Ngân hàng',
    icon: <BankOutlined />,
    basePath: '/ngan-hang',
    tabs: [
      leaf('/ngan-hang', 'thu-chi-tien', 'Thu/chi tiền'),
      leaf('/ngan-hang', 'bao-cao', 'Báo cáo'),
    ],
    // Menu trái theo ảnh MISA 07/12/2026: cùng các hộp của Quỹ nhưng mở ở chế độ tiền gửi, thêm Chuyển tiền nội bộ.
    // Trả lương, Ngân hàng điện tử chưa dùng nên chưa đưa vào.
    actions: [
      dialogLeaf('/ngan-hang', 'thu-tien', 'Thu tiền', 'receipt', 'bank'),
      dialogLeaf('/ngan-hang', 'thu-tien-khach-hang', 'Thu tiền khách hàng', 'collect', 'bank'),
      dialogLeaf(
        '/ngan-hang',
        'thu-tien-khach-hang-hang-loat',
        'Thu tiền khách hàng hàng loạt',
        'collect-batch',
        'bank',
      ),
      dialogLeaf('/ngan-hang', 'chi-tien', 'Chi tiền', 'payment', 'bank'),
      dialogLeaf('/ngan-hang', 'tra-tien-nha-cung-cap', 'Trả tiền nhà cung cấp', 'pay', 'bank'),
      dialogLeaf('/ngan-hang', 'nop-thue', 'Nộp thuế', 'tax', 'bank'),
      dialogLeaf('/ngan-hang', 'nop-bao-hiem', 'Nộp bảo hiểm', 'insurance', 'bank'),
      dialogLeaf('/ngan-hang', 'chuyen-tien-noi-bo', 'Chuyển tiền nội bộ', 'transfer', 'bank'),
    ],
  },
  {
    key: 'mua-hang',
    label: 'Mua hàng',
    icon: <ShoppingCartOutlined />,
    basePath: '/mua-hang',
    tabs: [
      leaf('/mua-hang', 'don-mua-hang', 'Đơn mua hàng'),
      leaf('/mua-hang', 'mua-hang-hoa-dich-vu', 'Mua hàng hóa/dịch vụ'),
      leaf('/mua-hang', 'tra-lai-hang-mua', 'Trả lại hàng mua'),
      leaf('/mua-hang', 'cong-no', 'Công nợ'),
      leaf('/mua-hang', 'bao-cao', 'Báo cáo'),
    ],
    actions: [
      leaf('/mua-hang', 'doi-tru-chung-tu', 'Đối trừ chứng từ'),
      leaf('/mua-hang', 'doi-tru-chung-tu-nhieu-doi-tuong', 'Đối trừ chứng từ nhiều đối tượng'),
      leaf('/mua-hang', 'bo-doi-tru', 'Bỏ đối trừ'),
      leaf('/mua-hang', 'bu-tru-cong-no', 'Bù trừ công nợ'),
      dialogLeaf('/mua-hang', 'tra-tien-nha-cung-cap', 'Trả tiền nhà cung cấp', 'pay'),
    ],
  },
  {
    key: 'ban-hang',
    label: 'Bán hàng',
    icon: <DollarOutlined />,
    basePath: '/ban-hang',
    tabs: [
      leaf('/ban-hang', 'bao-gia', 'Báo giá'),
      leaf('/ban-hang', 'don-dat-hang', 'Đơn đặt hàng'),
      leaf('/ban-hang', 'ban-hang', 'Bán hàng'),
      leaf('/ban-hang', 'xuat-hoa-don', 'Xuất hóa đơn'),
      leaf('/ban-hang', 'tra-lai-hang-ban', 'Trả lại hàng bán'),
      leaf('/ban-hang', 'cong-no', 'Công nợ'),
      leaf('/ban-hang', 'bao-cao', 'Báo cáo'),
    ],
    actions: [
      leaf('/ban-hang', 'doanh-thu-nhan-truoc', 'Doanh thu nhận trước'),
      dialogLeaf('/ban-hang', 'thu-tien-khach-hang', 'Thu tiền khách hàng', 'collect'),
      dialogLeaf(
        '/ban-hang',
        'thu-tien-khach-hang-hang-loat',
        'Thu tiền khách hàng hàng loạt',
        'collect-batch',
      ),
      leaf('/ban-hang', 'doi-tru-chung-tu', 'Đối trừ chứng từ'),
      leaf('/ban-hang', 'doi-tru-chung-tu-nhieu-doi-tuong', 'Đối trừ chứng từ nhiều đối tượng'),
      leaf('/ban-hang', 'bo-doi-tru', 'Bỏ đối trừ'),
      leaf('/ban-hang', 'bu-tru-cong-no', 'Bù trừ công nợ'),
      leaf('/ban-hang', 'dot-thu-no', 'Đợt thu nợ'),
    ],
  },
  {
    key: 'kho',
    label: 'Kho',
    icon: <InboxOutlined />,
    basePath: '/kho',
    tabs: [
      // Thêm ngoài tài liệu chức năng theo yêu cầu 03/12/2026: xem tồn kho tập trung.
      leaf('/kho', 'ton-kho', 'Tồn kho'),
      leaf('/kho', 'nhap-xuat-kho', 'Nhập/xuất kho'),
      // Thêm ngoài MISA theo yêu cầu 04/12/2026: dòng bán đang chờ hàng, chờ phân bổ phiếu nhập.
      leaf('/kho', 'cho-hang-ve', 'Chờ hàng về'),
      leaf('/kho', 'chuyen-kho', 'Chuyển kho'),
      leaf('/kho', 'kiem-ke', 'Kiểm kê'),
      // Chuyển từ Danh mục → Vật tư hàng hóa theo yêu cầu 08/12/2026.
      leaf('/kho', 'danh-sach-kho', 'Danh sách kho'),
      leaf('/kho', 'bao-cao', 'Báo cáo'),
    ],
    actions: [leaf('/kho', 'tinh-gia-xuat-kho', 'Tính giá xuất kho')],
  },
  {
    // Thêm ngoài MISA theo yêu cầu 09/12/2026: theo dõi giao hàng đi và hàng mua về, ai cũng xem.
    key: 'giao-nhan',
    label: 'Giao nhận',
    icon: <CarOutlined />,
    basePath: '/giao-nhan',
    tabs: [
      leaf('/giao-nhan', 'giam-sat', 'Giám sát'),
      leaf('/giao-nhan', 'ban-do', 'Bản đồ'),
      leaf('/giao-nhan', 'don-di', 'Đơn đi'),
      leaf('/giao-nhan', 'hang-ve', 'Hàng về'),
      leaf('/giao-nhan', 'nguoi-giao', 'Người giao'),
    ],
    actions: [],
  },
  {
    key: 'cong-cu-dung-cu',
    label: 'Công cụ dụng cụ',
    icon: <ToolOutlined />,
    basePath: '/cong-cu-dung-cu',
    tabs: [
      leaf('/cong-cu-dung-cu', 'so-theo-doi', 'Sổ theo dõi CCDC'),
      leaf('/cong-cu-dung-cu', 'ghi-tang', 'Ghi tăng'),
      leaf('/cong-cu-dung-cu', 'phan-bo-chi-phi', 'Phân bổ chi phí'),
      leaf('/cong-cu-dung-cu', 'ghi-giam', 'Ghi giảm'),
      leaf('/cong-cu-dung-cu', 'kiem-ke', 'Kiểm kê'),
      // Chuyển từ Danh mục vào module theo yêu cầu 08/12/2026.
      leaf('/cong-cu-dung-cu', 'loai-cong-cu-dung-cu', 'Loại công cụ dụng cụ'),
      leaf('/cong-cu-dung-cu', 'bao-cao', 'Báo cáo'),
    ],
    actions: [
      dialogLeaf('/cong-cu-dung-cu', 'ghi-tang-moi', 'Ghi tăng', 'tool-increase'),
      dialogLeaf(
        '/cong-cu-dung-cu',
        'ghi-tang-hang-loat',
        'Ghi tăng CCDC hàng loạt',
        'tool-increase-bulk',
      ),
      dialogLeaf('/cong-cu-dung-cu', 'phan-bo-chi-phi-moi', 'Phân bổ chi phí', 'tool-allocation'),
      dialogLeaf('/cong-cu-dung-cu', 'ghi-giam-moi', 'Ghi giảm', 'tool-decrease'),
      dialogLeaf('/cong-cu-dung-cu', 'kiem-ke-moi', 'Kiểm kê', 'tool-stocktake'),
      dialogLeaf('/cong-cu-dung-cu', 'khai-bao-dau-ky', 'Khai báo CCDC đầu kỳ', 'tool-opening'),
    ],
  },
];

/** Menu Danh mục. `items` rỗng nghĩa là bản thân nhóm là một mục. */
export interface CatalogGroup {
  label: string;
  items: string[];
}

export const catalogGroups: CatalogGroup[] = [
  {
    label: 'Tài khoản',
    items: [
      'Hệ thống tài khoản',
      'Tài khoản kết chuyển',
      'Tài khoản ngầm định',
      'Định khoản tự động',
    ],
  },
  { label: 'Cơ cấu tổ chức', items: [] },
  {
    label: 'Đối tượng',
    items: ['Khách hàng', 'Nhà cung cấp', 'Nhân viên', 'Nhóm khách hàng, nhà cung cấp'],
  },
  { label: 'Lương nhân viên', items: ['Ký hiệu chấm công', 'Biểu tính thuế thu nhập'] },
  {
    label: 'Vật tư hàng hóa',
    items: ['Vật tư hàng hóa', 'Nhóm vật tư, hàng hóa, dịch vụ', 'Đơn vị tính'],
  },
  { label: 'Khoản mục chi phí', items: [] },
  { label: 'Ngân hàng', items: ['Ngân hàng', 'Tài khoản ngân hàng'] },
  {
    label: 'Khác',
    items: [
      'Điều khoản thanh toán',
      'Mục thu/chi',
      'Mã thống kê',
      'Biểu thuế tiêu thụ đặc biệt',
      'Biểu thuế tài nguyên',
      'Loại tiền',
      'Hình thức thanh toán',
      'Mẫu số hóa đơn',
    ],
  },
];

export const catalogPath = (label: string) => `/danh-muc/${toSlug(label)}`;

export const systemMenu: NavLeaf[] = [
  { path: '/he-thong/quan-ly-nguoi-dung', label: 'Quản lý người dùng' },
  { path: '/he-thong/vai-tro-va-quyen', label: 'Vai trò và quyền' },
  { path: '/he-thong/khoa-so', label: 'Khóa sổ' },
  { path: '/he-thong/nhat-ky-truy-cap', label: 'Nhật ký truy cập' },
];

/** Mục cuối menu Nghiệp vụ như MISA, không thuộc module nào. */
export const openingBalancesPage: NavLeaf = { path: '/so-du-ban-dau', label: 'Nhập số dư ban đầu' };

/** Tài khoản của người đang đăng nhập, mở từ tên ở góc phải thanh trên hoặc menu Tệp. */
export const accountPage: NavLeaf = { path: '/tai-khoan', label: 'Tài khoản của tôi' };

/** Các trang toàn cục không thuộc module nào. */
export const globalPages: NavLeaf[] = [
  openingBalancesPage,
  accountPage,
  { path: '/bao-cao', label: 'Báo cáo' },
  { path: '/tim-chung-tu', label: 'Tìm chứng từ' },
];

export interface NavEntry extends NavLeaf {
  /** Nhóm hiển thị khi tìm kiếm, ví dụ "Mua hàng" hoặc "Danh mục › Đối tượng". */
  group: string;
}

/** Danh sách phẳng mọi trang, dùng để sinh route và ô tìm tính năng. */
export function flattenNav(): NavEntry[] {
  const entries: NavEntry[] = [];
  for (const module of navModules) {
    for (const tab of module.tabs) entries.push({ ...tab, group: module.label });
    for (const action of module.actions) entries.push({ ...action, group: module.label });
  }
  for (const group of catalogGroups) {
    if (group.items.length === 0) {
      entries.push({ path: catalogPath(group.label), label: group.label, group: 'Danh mục' });
    } else {
      for (const item of group.items) {
        entries.push({ path: catalogPath(item), label: item, group: `Danh mục › ${group.label}` });
      }
    }
  }
  for (const page of systemMenu) entries.push({ ...page, group: 'Hệ thống' });
  for (const page of globalPages) entries.push({ ...page, group: 'Chung' });
  return entries;
}

const allEntries = flattenNav();

export function findEntry(pathname: string): NavEntry | undefined {
  return allEntries.find((entry) => entry.path === pathname);
}

export function findModule(pathname: string): NavModule | undefined {
  return navModules.find(
    (module) => pathname === module.basePath || pathname.startsWith(`${module.basePath}/`),
  );
}
