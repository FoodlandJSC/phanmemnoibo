import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import {
  ORDER_STATUS_LABELS,
  type BreakdownRow,
  type CustomerStat,
  type CustomerStatus,
  type ItemStat,
  type OrderLine,
  type OrderStat,
  type PurchaseLine,
  type StaffStat,
} from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

export const STATUS_LABELS: Record<CustomerStatus, string> = {
  new: 'Mới',
  bought: 'Có mua',
  other: 'Mua qua NV khác',
  outside: 'Ngoài danh sách phụ trách',
  lost: 'Mất',
  idle: 'Lâu không mua',
  never: 'Chưa mua',
};

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const optionalNumber = (p: ValueFormatterParams) => (p.value === null || p.value === undefined ? '' : fmtNumber(p.value as number));
const date = (p: ValueFormatterParams) => fmtDate(p.value as string | null);
/** `cellClass` riêng của cột thay lớp canh phải của `type`, nên phải thêm lại. */
const right = (className = '') => `ag-right-aligned-cell ${className}`.trim();

const numeric = { type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: number } satisfies ColDef;
const dateColumn = { cellDataType: 'dateString', valueFormatter: date, cellStyle: { textAlign: 'center' }, headerClass: 'header-center' } satisfies ColDef;

/** Phần trăm một chữ số thập phân. */
const percentText = (value: number) => `${value.toFixed(1).replace('.', ',')}%`;

/** Tăng giảm so với kỳ so sánh, dạng số tiền; xanh khi tăng, đỏ khi giảm. */
const changeColumn = <T,>(headerName: string, get: (row: T) => number, colId = 'change'): ColDef<T> => ({
  colId,
  headerName,
  headerTooltip: 'Kỳ này trừ kỳ so sánh (chọn ở ô "So sánh với").',
  width: 130,
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueGetter: (p) => (p.data && !(p.data as { totalLabel?: string }).totalLabel ? get(p.data) : null),
  valueFormatter: (p) => (p.value === null ? '' : `${(p.value as number) > 0 ? '+' : ''}${fmtNumber(p.value as number)}`),
  cellClass: (p) => right((p.value as number | null) === null ? '' : (p.value as number) > 0 ? 'stats-up' : (p.value as number) < 0 ? 'stats-down' : ''),
});

/** Tỷ trọng doanh thu của dòng trong tổng của chính kỳ đó. */
const shareColumn = <T,>(total: number, get: (row: T) => number, colId = 'share', headerName = '% doanh thu', headerTooltip?: string): ColDef<T> => ({
  colId,
  headerName,
  headerTooltip,
  width: 110,
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueGetter: (p) => (p.data && total > 0 && !(p.data as { totalLabel?: string }).totalLabel ? (get(p.data) / total) * 100 : null),
  valueFormatter: (p) => (p.value === null ? '' : percentText(p.value as number)),
});

/** Tăng giảm theo phần trăm; "Mới" khi kỳ so sánh chưa bán. */
const percentChangeColumn = <T,>(headerName: string, current: (row: T) => number, previous: (row: T) => number, colId = 'percentChange'): ColDef<T> => ({
  colId,
  headerName,
  headerTooltip: '(Kỳ này - kỳ so sánh) / kỳ so sánh. "Mới": kỳ so sánh chưa có.',
  width: 105,
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueGetter: (p) => {
    if (!p.data || (p.data as { totalLabel?: string }).totalLabel) return null;
    const before = previous(p.data);
    if (before === 0) return current(p.data) > 0 ? Number.POSITIVE_INFINITY : null;
    return ((current(p.data) - before) / Math.abs(before)) * 100;
  },
  valueFormatter: (p) => {
    const value = p.value as number | null;
    if (value === null) return '';
    if (value === Number.POSITIVE_INFINITY) return 'Mới';
    return `${value > 0 ? '+' : ''}${percentText(value)}`;
  },
  cellClass: (p) => right((p.value as number | null) === null ? '' : (p.value as number) > 0 ? 'stats-up' : (p.value as number) < 0 ? 'stats-down' : ''),
});

const rank: ColDef = {
  colId: 'rank',
  headerName: '#',
  width: 60,
  sortable: false,
  filter: false,
  valueGetter: (p) => (p.node?.rowPinned ? null : (p.node?.rowIndex ?? 0) + 1),
};

/**
 * Mọi mặt hàng đã bán ở kỳ này hoặc kỳ so sánh. `totalRevenue` và `prevTotalRevenue` là tổng doanh thu của từng kỳ,
 * để tính tỷ trọng của mặt hàng trong chính kỳ đó.
 */
const profitHeader = {
  headerName: 'Lợi nhuận',
  headerTooltip: 'Giá bán trừ giá nhập (giá gốc + thuế + phí vận chuyển − chiết khấu), chỉ các dòng đã xuất kho.',
  width: 140,
} as const;

/** Bỏ cột lợi nhuận với người không được xem. */
export const withoutProfit = <T,>(columns: ColDef<T>[], canSee: boolean) => (canSee ? columns : columns.filter((c) => (c.field as string | undefined) !== 'profit'));

export const itemColumns = (totalRevenue: number, prevTotalRevenue: number): ColDef<ItemStat>[] => [
  rank as ColDef<ItemStat>,
  { field: 'code', headerName: 'Mã hàng', width: 150 },
  { field: 'name', headerName: 'Tên hàng', flex: 1, minWidth: 220 },
  { field: 'categoryName', headerName: 'Nhóm hàng', width: 170 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng bán', width: 125, ...numeric },
  { field: 'prevQuantity', headerName: 'SL kỳ so sánh', headerTooltip: 'Số lượng bán ở kỳ so sánh.', width: 125, ...numeric },
  changeColumn<ItemStat>('Tăng giảm SL', (r) => r.quantity - r.prevQuantity, 'quantityChange'),
  { field: 'revenue', headerName: 'Doanh thu', headerTooltip: 'Chưa thuế, sau chiết khấu, trừ hàng trả lại.', sort: 'desc', width: 135, ...numeric },
  { field: 'prevRevenue', headerName: 'DT kỳ so sánh', headerTooltip: 'Doanh thu ở kỳ so sánh.', width: 135, ...numeric },
  changeColumn<ItemStat>('Tăng giảm DT', (r) => r.revenue - r.prevRevenue),
  percentChangeColumn<ItemStat>('Tăng giảm %', (r) => r.revenue, (r) => r.prevRevenue),
  shareColumn<ItemStat>(totalRevenue, (r) => r.revenue, 'share', '% doanh thu', 'Doanh thu của mặt hàng chia tổng doanh thu của kỳ đang xem.'),
  shareColumn<ItemStat>(prevTotalRevenue, (r) => r.prevRevenue, 'prevShare', '% kỳ so sánh', 'Doanh thu của mặt hàng chia tổng doanh thu của kỳ so sánh.'),
  { field: 'profit', ...profitHeader, ...numeric, valueFormatter: optionalNumber },
  { field: 'orders', headerName: 'Số đơn', width: 90, ...numeric },
  { field: 'customers', headerName: 'Số khách', width: 100, ...numeric },
  { field: 'lastDate', headerName: 'Bán gần nhất', width: 130, ...dateColumn },
];

const statusColumn: ColDef<CustomerStat> = {
  field: 'status',
  headerName: 'Trạng thái',
  width: 200,
  valueFormatter: (p) => (p.value ? STATUS_LABELS[p.value as CustomerStatus] : ''),
  cellClass: (p) => (p.value === 'lost' ? 'stats-down' : p.value === 'new' ? 'stats-up' : ''),
};

/** Khách hàng: mua nhiều lần, nhiều tiền, đã mất, mới. */
export const customerColumns: ColDef<CustomerStat>[] = [
  { field: 'code', headerName: 'Mã khách', width: 110 },
  { field: 'name', headerName: 'Tên khách hàng', flex: 1, minWidth: 230 },
  { field: 'groupName', headerName: 'Kênh (nhóm KH)', width: 170 },
  { field: 'region', headerName: 'Vùng miền', width: 120 },
  { field: 'salesPersonName', headerName: 'NV phụ trách', width: 150 },
  { field: 'orders', headerName: 'Số lần mua', headerTooltip: 'Số đơn trong kỳ.', width: 115, ...numeric },
  { field: 'quantity', headerName: 'Số lượng', width: 100, ...numeric },
  { field: 'revenue', headerName: 'Doanh thu', width: 135, ...numeric },
  { field: 'prevRevenue', headerName: 'DT kỳ so sánh', width: 135, ...numeric },
  changeColumn<CustomerStat>('Tăng giảm DT', (r) => r.revenue - r.prevRevenue),
  { field: 'profit', ...profitHeader, ...numeric, valueFormatter: optionalNumber },
  { field: 'itemKinds', headerName: 'Số loại hàng', width: 115, ...numeric },
  { field: 'createdDate', headerName: 'Ngày thêm KH', headerTooltip: 'Ngày khách được thêm vào danh mục khách hàng. Thêm trong kỳ = khách mới.', width: 125, ...dateColumn },
  { field: 'firstDate', headerName: 'Mua lần đầu', width: 125, ...dateColumn },
  { field: 'lastDate', headerName: 'Mua gần nhất', width: 130, ...dateColumn },
  { field: 'daysSince', headerName: 'Cách đây (ngày)', headerTooltip: 'Từ lần mua gần nhất đến cuối kỳ (đến hôm nay nếu kỳ chưa kết thúc).', width: 135, ...numeric, valueFormatter: optionalNumber },
  statusColumn,
];

/** Vùng miền, kênh khách hàng. */
export const breakdownColumns = (label: string, totalRevenue: number): ColDef<BreakdownRow>[] => [
  { field: 'label', headerName: label, flex: 1, minWidth: 220 },
  { field: 'customers', headerName: 'Số khách', width: 100, ...numeric },
  { field: 'orders', headerName: 'Số đơn', width: 90, ...numeric },
  { field: 'quantity', headerName: 'Số lượng', width: 100, ...numeric },
  { field: 'revenue', headerName: 'Doanh thu', sort: 'desc', width: 140, ...numeric },
  shareColumn<BreakdownRow>(totalRevenue, (r) => r.revenue),
  { field: 'prevRevenue', headerName: 'DT kỳ so sánh', width: 135, ...numeric },
  changeColumn<BreakdownRow>('Tăng giảm DT', (r) => r.revenue - r.prevRevenue),
  { field: 'profit', ...profitHeader, ...numeric, valueFormatter: optionalNumber },
  { field: 'topItem', headerName: 'Mặt hàng nổi bật', headerTooltip: 'Mặt hàng doanh thu cao nhất.', width: 240 },
];

/** Nhân viên bán hàng (trang của ban giám đốc). */
export const staffColumns: ColDef<StaffStat>[] = [
  { field: 'code', headerName: 'Mã NV', width: 100 },
  { field: 'name', headerName: 'Nhân viên bán hàng', flex: 1, minWidth: 190 },
  { field: 'revenue', headerName: 'Doanh thu', sort: 'desc', width: 135, ...numeric },
  { field: 'prevRevenue', headerName: 'DT kỳ so sánh', width: 135, ...numeric },
  changeColumn<StaffStat>('Tăng giảm DT', (r) => r.revenue - r.prevRevenue),
  { field: 'profit', ...profitHeader, ...numeric, valueFormatter: optionalNumber },
  {
    colId: 'margin',
    headerName: '% lãi',
    width: 85,
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueGetter: (p) => (p.data && p.data.profit !== null && p.data.revenue > 0 ? (p.data.profit / p.data.revenue) * 100 : null),
    valueFormatter: (p) => (p.value === null ? '' : percentText(p.value as number)),
  },
  { field: 'orders', headerName: 'Số đơn', width: 90, ...numeric },
  { field: 'assignedCustomers', headerName: 'Khách phụ trách', headerTooltip: 'Số khách đang giao cho nhân viên (theo nhân viên phụ trách ghi trên khách hàng).', width: 130, ...numeric },
  { field: 'customers', headerName: 'Số khách mua', headerTooltip: 'Số khách có đơn trong kỳ.', width: 120, ...numeric },
  { field: 'newCustomers', headerName: 'Khách mới', headerTooltip: 'Khách mới thêm vào danh mục khách hàng trong kỳ và thuộc danh sách phụ trách của nhân viên.', width: 105, ...numeric },
  { field: 'inactiveCustomers', headerName: 'Khách không mua', headerTooltip: 'Khách trong danh sách phụ trách không mua gì trong kỳ.', width: 135, ...numeric, cellClass: (p) => right((p.value as number) > 0 ? 'stats-down' : '') },
  { field: 'lostRevenue', headerName: 'DT mất', headerTooltip: 'Doanh thu ở kỳ so sánh của các khách không mua trong kỳ.', width: 120, ...numeric },
  { field: 'itemKinds', headerName: 'Số loại hàng', width: 115, ...numeric },
];

/** Đơn bán; bấm đúp để mở chứng từ. */
export const orderColumns: ColDef<OrderStat>[] = [
  { field: 'date', headerName: 'Ngày', width: 120, ...dateColumn },
  { field: 'number', headerName: 'Số chứng từ', width: 130 },
  { field: 'customerName', headerName: 'Khách hàng', flex: 1, minWidth: 230 },
  { field: 'salesPersonName', headerName: 'NV bán hàng', width: 150 },
  { field: 'itemKinds', headerName: 'Số loại hàng', width: 115, ...numeric },
  { field: 'quantity', headerName: 'Số lượng', width: 100, ...numeric },
  { field: 'revenue', headerName: 'Doanh thu', width: 130, ...numeric },
  { field: 'profit', ...profitHeader, ...numeric, valueFormatter: optionalNumber },
  { field: 'status', headerName: 'Trạng thái', width: 110, valueFormatter: (p) => ORDER_STATUS_LABELS[p.value as OrderStat['status']] ?? '' },
];

/** Các dòng hàng của một đơn bán. */
export const orderLineColumns: ColDef<OrderLine>[] = [
  { field: 'itemCode', headerName: 'Mã hàng', width: 150 },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng', width: 100, ...numeric },
  { field: 'unitPrice', headerName: 'Đơn giá', headerTooltip: 'Doanh thu chia số lượng (đã trừ chiết khấu).', width: 120, ...numeric },
  { field: 'revenue', headerName: 'Doanh thu', width: 130, ...numeric },
];

/** Hộp "khách mua những gì, khi nào". */
export const purchaseLineColumns: ColDef<PurchaseLine>[] = [
  { field: 'date', headerName: 'Ngày', width: 120, ...dateColumn },
  { field: 'number', headerName: 'Số chứng từ', width: 130 },
  { field: 'itemCode', headerName: 'Mã hàng', width: 150 },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng', width: 100, ...numeric },
  { field: 'revenue', headerName: 'Doanh thu', width: 130, ...numeric },
  { field: 'isReturn', headerName: 'Ghi chú', width: 110, valueFormatter: (p) => (p.value ? 'Hàng trả lại' : '') },
];

/** Hộp "khách mua những gì": gộp theo mặt hàng. */
export interface PurchaseByItem {
  id: string;
  itemCode: string;
  itemName: string;
  unit: string;
  times: number;
  quantity: number;
  revenue: number;
  lastDate: string;
}

export const purchaseByItemColumns: ColDef<PurchaseByItem>[] = [
  { field: 'itemCode', headerName: 'Mã hàng', width: 150 },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'times', headerName: 'Số lần mua', width: 115, ...numeric },
  { field: 'quantity', headerName: 'Số lượng', sort: 'desc', width: 110, ...numeric },
  { field: 'revenue', headerName: 'Doanh thu', width: 130, ...numeric },
  { field: 'lastDate', headerName: 'Mua gần nhất', width: 130, ...dateColumn },
];

export { percentText };
