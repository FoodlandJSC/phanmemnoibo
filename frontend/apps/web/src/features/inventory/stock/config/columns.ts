import { createElement } from 'react';
import type { CellClassParams, ColDef, ICellRendererParams, ValueFormatterParams } from 'ag-grid-community';
import { compareStockAlert, EXPIRY_WARNING_MONTHS, type StockAlert, type StockDetail, type StockRow } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';

/** Dòng của lưới; dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type StockGridRow = StockRow & { totalLabel?: string; alert?: StockAlert };

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
/** Số 0 để trống cho đỡ rối ở các cột ít khi có dữ liệu. */
const optional = (p: ValueFormatterParams) => (p.value ? fmtNumber(p.value as number) : '');

/** `cellClass` riêng của cột sẽ thay lớp canh phải của `type`, nên phải thêm lại. */
const right = (className: string) => `ag-right-aligned-cell ${className}`;

const numberColumn = {
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueFormatter: number,
} satisfies ColDef;

const dateColumn = {
  cellDataType: 'dateString',
  valueFormatter: (p: ValueFormatterParams) => fmtDate(p.value as string | null),
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
} satisfies ColDef;

/** Lớp màu cho hạn sử dụng: đã hết hạn hoặc còn trong ngưỡng cảnh báo. */
function expiryClass(params: CellClassParams) {
  const value = params.value as string | null | undefined;
  if (!value) return '';
  if (value < dayjs().format(ISO_DATE)) return 'stock-danger';
  return value <= dayjs().add(EXPIRY_WARNING_MONTHS, 'month').format(ISO_DATE) ? 'stock-warn' : '';
}

/** Cột "Cảnh báo": nhãn màu theo mức độ (đỏ, vàng, xám), kèm chữ để không chỉ dựa vào màu; xếp theo mức nặng nhất. */
const alertColumn: ColDef<StockGridRow> = {
  colId: 'alert',
  headerName: 'Cảnh báo',
  width: 220,
  pinned: 'left',
  cellClass: (p) => (p.data?.alert && !p.node?.rowPinned ? `stock-cell-${p.data.alert.level}` : ''),
  valueGetter: (p) => (p.data?.alert && !p.node?.rowPinned ? p.data.alert.label : ''),
  comparator: (_a, _b, nodeA, nodeB) => (nodeA.data?.alert && nodeB.data?.alert ? compareStockAlert(nodeA.data.alert, nodeB.data.alert) : 0),
  cellRenderer: (p: ICellRendererParams<StockGridRow>) => {
    const alert = p.data?.alert;
    if (!alert || p.node.rowPinned || !alert.label) return null;
    return createElement('span', { className: `stock-tag stock-tag-${alert.level}` }, alert.more > 0 ? `${alert.label} +${alert.more}` : alert.label);
  },
};

export const stockColumns: ColDef<StockGridRow>[] = [
  alertColumn,
  { field: 'code', headerName: 'Mã hàng', width: 150, pinned: 'left', valueFormatter: (p) => p.data?.totalLabel ?? p.value },
  { field: 'name', headerName: 'Tên hàng', width: 230, pinned: 'left' },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  {
    field: 'quantity',
    headerName: 'Tồn',
    width: 100,
    ...numberColumn,
    cellClass: (p) => {
      if (p.node.rowPinned) return right('');
      if ((p.data?.quantity ?? 0) < 0) return right('stock-danger');
      return right(p.data?.warnings.includes('belowMin') ? 'stock-low' : '');
    },
  },
  {
    field: 'waitingQuantity',
    headerName: 'Chờ hàng về',
    headerTooltip: 'Đã lập phiếu xuất cho khách nhưng chưa có hàng để lấy.',
    width: 120,
    ...numberColumn,
    valueFormatter: optional,
  },
  {
    field: 'orderedQuantity',
    headerName: 'Khách đặt',
    headerTooltip: 'Khách đã đặt trên đơn đặt hàng, chưa giao.',
    width: 110,
    ...numberColumn,
    valueFormatter: optional,
  },
  { field: 'availableQuantity', headerName: 'Có thể bán', headerTooltip: 'Tồn trừ phần khách đã đặt.', width: 115, ...numberColumn },
  {
    field: 'incomingQuantity',
    headerName: 'Đang về',
    headerTooltip: 'Đã đặt nhà cung cấp trên đơn mua hàng, chưa nhận.',
    width: 100,
    ...numberColumn,
    valueFormatter: optional,
  },
  { field: 'nearestExpiry', headerName: 'Hạn gần nhất', width: 150, ...dateColumn, cellClass: expiryClass },
  // ADMIN, mua hàng, bán hàng, kế toán, thủ kho được xem; vai trò khác chặn khi có đăng nhập.
  { field: 'value', headerName: 'Giá trị tồn', width: 130, ...numberColumn },
];

const priceColumn = { width: 105, ...numberColumn, valueFormatter: optional } satisfies ColDef;
/** Thu hẹp năm cột đầu để các cột giá vừa một màn hình. */
const PRICE_VIEW_WIDTHS = [190, 120, 160, 65, 80];

/** Chế độ xem "Giá" của lưới. */
export const priceColumns: ColDef<StockGridRow>[] = [
  ...stockColumns.slice(0, 5).map((column, i) => ({ ...column, width: PRICE_VIEW_WIDTHS[i]! })),
  { field: 'costBeforeTax', headerName: 'Giá gốc', headerTooltip: 'Chưa thuế, lần nhập gần nhất.', ...priceColumn },
  { field: 'costTax', headerName: 'Tiền thuế', ...priceColumn, width: 90 },
  { field: 'costShipping', headerName: 'Phí vận chuyển', ...priceColumn, width: 125 },
  { field: 'cost', headerName: 'Giá nhập', headerTooltip: 'Giá gốc + thuế + phí vận chuyển.', ...priceColumn },
  { field: 'fixedSalePrice', headerName: 'Giá bán cố định', ...priceColumn, width: 125 },
  { field: 'salePrice1', headerName: 'Giá bán 1', ...priceColumn },
  {
    field: 'minSalePrice',
    headerName: 'Bán thấp nhất',
    headerTooltip: 'Giá bán chưa thuế trong kỳ. Tô đỏ khi thấp hơn giá nhập (bán lỗ).',
    ...priceColumn,
    width: 130,
    cellClass: (p) => right(p.data?.cost && p.data.minSalePrice !== null && p.data.minSalePrice < p.data.cost ? 'stock-danger' : ''),
  },
  { field: 'maxSalePrice', headerName: 'Bán cao nhất', headerTooltip: 'Giá bán chưa thuế trong kỳ.', ...priceColumn, width: 120 },
];

type Detail<K extends keyof StockDetail> = StockDetail[K][number];

const small = { type: 'rightAligned', valueFormatter: number } satisfies ColDef;

export const warehouseColumns: ColDef<Detail<'warehouses'>>[] = [
  { field: 'warehouseCode', headerName: 'Mã kho', width: 120 },
  { field: 'warehouseName', headerName: 'Tên kho', flex: 1, minWidth: 200 },
  { field: 'quantity', headerName: 'Tồn', width: 130, ...small },
  { field: 'waitingQuantity', headerName: 'Chờ hàng về', width: 130, ...small, valueFormatter: optional },
  { field: 'value', headerName: 'Giá trị tồn', width: 160, ...small },
];

export const lotColumns: ColDef<Detail<'lots'>>[] = [
  { field: 'receiptNo', headerName: 'Số phiếu nhập', width: 130 },
  { field: 'receiptDate', headerName: 'Ngày nhập', width: 110, ...dateColumn },
  { field: 'warehouseCode', headerName: 'Kho', width: 80 },
  { field: 'lotNo', headerName: 'Số lô', width: 90 },
  { field: 'expiryDate', headerName: 'Hạn sử dụng', width: 120, ...dateColumn, cellClass: expiryClass },
  { field: 'quantity', headerName: 'SL nhập', width: 90, ...small },
  { field: 'remaining', headerName: 'SL còn', width: 90, ...small },
  { field: 'costBeforeTax', headerName: 'Giá gốc', width: 110, ...small, valueFormatter: optional },
  { field: 'costTax', headerName: 'Tiền thuế', width: 100, ...small, valueFormatter: optional },
  { field: 'costShipping', headerName: 'Phí vận chuyển', width: 130, ...small, valueFormatter: optional },
  { field: 'unitCost', headerName: 'Giá nhập', headerTooltip: 'Giá gốc + thuế + phí vận chuyển.', width: 110, ...small },
  { field: 'value', headerName: 'Giá trị còn', flex: 1, minWidth: 130, ...small },
];

export const movementColumns: ColDef<Detail<'movements'>>[] = [
  { field: 'date', headerName: 'Ngày', width: 120, ...dateColumn },
  { field: 'docNo', headerName: 'Số chứng từ', width: 130 },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 260 },
  { field: 'warehouseCode', headerName: 'Kho', width: 90 },
  { field: 'inQuantity', headerName: 'Nhập', width: 110, ...small, valueFormatter: optional },
  { field: 'outQuantity', headerName: 'Xuất', width: 110, ...small, valueFormatter: optional },
  { field: 'balance', headerName: 'Tồn', width: 110, ...small },
];

export const salesColumns: ColDef<Detail<'sales'>>[] = [
  { field: 'date', headerName: 'Ngày', width: 120, ...dateColumn },
  { field: 'docNo', headerName: 'Số chứng từ', width: 130 },
  { field: 'customerName', headerName: 'Khách hàng', flex: 1, minWidth: 240 },
  { field: 'quantity', headerName: 'Số lượng', width: 110, ...small },
  { field: 'salePrice', headerName: 'Đơn giá bán', width: 130, ...small },
  { field: 'amount', headerName: 'Thành tiền', width: 140, ...small },
];

export const pendingColumns: ColDef<Detail<'pending'>>[] = [
  {
    field: 'kind',
    headerName: 'Loại',
    width: 120,
    valueFormatter: (p) => (p.value === 'incoming' ? 'Đang về' : p.value ? 'Khách đặt' : ''),
  },
  { field: 'orderNo', headerName: 'Số đơn', width: 130 },
  { field: 'orderDate', headerName: 'Ngày đơn', width: 120, ...dateColumn },
  { field: 'partnerName', headerName: 'Nhà cung cấp / Khách hàng', flex: 1, minWidth: 260 },
  { field: 'quantity', headerName: 'Số lượng còn', width: 130, ...small },
];

export const purchaseColumns: ColDef<Detail<'purchases'>>[] = [
  { field: 'date', headerName: 'Ngày', width: 110, ...dateColumn },
  { field: 'docNo', headerName: 'Số phiếu nhập', width: 130 },
  { field: 'supplierName', headerName: 'Nhà cung cấp', flex: 1, minWidth: 190 },
  { field: 'quantity', headerName: 'Số lượng', width: 95, ...small },
  { field: 'costBeforeTax', headerName: 'Giá gốc', width: 105, ...small },
  { field: 'costTax', headerName: 'Tiền thuế', width: 95, ...small },
  { field: 'costShipping', headerName: 'Phí vận chuyển', width: 130, ...small },
  { field: 'cost', headerName: 'Giá nhập', headerTooltip: 'Giá gốc + thuế + phí vận chuyển, theo đơn vị tính chính.', width: 105, ...small },
  { field: 'amount', headerName: 'Thành tiền', headerTooltip: 'Đã gồm thuế và phí vận chuyển.', width: 125, ...small },
];

export const quoteColumns: ColDef<Detail<'quotes'>>[] = [
  { field: 'date', headerName: 'Ngày báo giá', width: 130, ...dateColumn },
  { field: 'quoteNo', headerName: 'Số báo giá', width: 130 },
  { field: 'customerName', headerName: 'Khách hàng', flex: 1, minWidth: 240 },
  { field: 'unit', headerName: 'ĐVT', width: 90 },
  { field: 'price', headerName: 'Giá báo (chưa thuế)', width: 170, ...small },
  {
    field: 'validUntil',
    headerName: 'Hiệu lực đến',
    width: 140,
    ...dateColumn,
    cellClass: (p) => (p.value && (p.value as string) < dayjs().format(ISO_DATE) ? 'stock-danger' : ''),
  },
];
