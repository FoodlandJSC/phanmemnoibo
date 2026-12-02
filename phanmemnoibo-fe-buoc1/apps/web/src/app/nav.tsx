import type { ReactNode } from 'react';
import {
  BankOutlined,
  DashboardOutlined,
  DollarOutlined,
  InboxOutlined,
  ShoppingCartOutlined,
  ToolOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { toSlug } from '@/shared/lib/slug';

/**
 * Cấu hình điều hướng, lấy theo tài liệu "Phân tích yêu cầu phần mềm" (20/11/2026).
 * Các mục ghi "Chưa sử dụng" trong tài liệu KHÔNG đưa vào (không phát triển ở giai đoạn đầu).
 * Mục "Công nợ" của Bàn làm việc (MISA không xem được) cũng chưa đưa vào, chờ xác nhận.
 */

export interface NavLeaf {
  path: string;
  label: string;
}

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

export const navModules: NavModule[] = [
  {
    key: 'ban-lam-viec',
    label: 'Bàn làm việc',
    icon: <DashboardOutlined />,
    basePath: '/ban-lam-viec',
    tabs: [
      leaf('/ban-lam-viec', 'tong-quan-tai-chinh', 'Tổng quan tài chính'),
      leaf('/ban-lam-viec', 'doanh-thu', 'Doanh thu'),
      leaf('/ban-lam-viec', 'lai-lo', 'Lãi lỗ'),
      leaf('/ban-lam-viec', 'ton-kho', 'Tồn kho'),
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
      leaf('/quy', 'bao-cao-phan-tich', 'Báo cáo phân tích'),
    ],
    actions: [],
  },
  {
    key: 'ngan-hang',
    label: 'Ngân hàng',
    icon: <BankOutlined />,
    basePath: '/ngan-hang',
    tabs: [
      leaf('/ngan-hang', 'thu-chi-tien', 'Thu/chi tiền'),
      leaf('/ngan-hang', 'bao-cao-phan-tich', 'Báo cáo phân tích'),
    ],
    actions: [],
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
      leaf('/mua-hang', 'tra-tien-nha-cung-cap', 'Trả tiền nhà cung cấp'),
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
      leaf('/kho', 'nhap-xuat-kho', 'Nhập/xuất kho'),
      leaf('/kho', 'chuyen-kho', 'Chuyển kho'),
      leaf('/kho', 'kiem-ke', 'Kiểm kê'),
      leaf('/kho', 'bao-cao', 'Báo cáo'),
    ],
    actions: [leaf('/kho', 'tinh-gia-xuat-kho', 'Tính giá xuất kho')],
  },
  {
    key: 'cong-cu-dung-cu',
    label: 'Công cụ dụng cụ',
    icon: <ToolOutlined />,
    basePath: '/cong-cu-dung-cu',
    tabs: [
      leaf('/cong-cu-dung-cu', 'so-theo-doi', 'Sổ theo dõi CCDC'),
      leaf('/cong-cu-dung-cu', 'ghi-tang', 'Ghi tăng'),
      leaf('/cong-cu-dung-cu', 'bao-cao-phan-tich', 'Báo cáo phân tích'),
    ],
    actions: [leaf('/cong-cu-dung-cu', 'khai-bao-dau-ky', 'Khai báo CCDC đầu kỳ')],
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
  { label: 'Loại công cụ dụng cụ', items: [] },
  { label: 'Loại tài sản cố định', items: [] },
  {
    label: 'Vật tư hàng hóa',
    items: ['Vật tư hàng hóa', 'Kho', 'Nhóm vật tư, hàng hóa, dịch vụ', 'Đơn vị tính'],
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
  { path: '/he-thong/nhat-ky-truy-cap', label: 'Nhật ký truy cập' },
];

/** Các trang toàn cục không thuộc module nào. */
export const globalPages: NavLeaf[] = [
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
