import type { ColDef } from 'ag-grid-community';
import {
  PURCHASE_ORDER_STATUS_LABEL,
  type PurchaseOrderStatus,
  type PurchaseOrderSummary,
} from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

/** Dòng của lưới danh sách; dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type PurchaseOrderGridRow = PurchaseOrderSummary & { totalLabel?: string };

// Giá trị là chuỗi yyyy-mm-dd: để bộ lọc ngày so sánh trên giá trị gốc, chỉ định dạng khi hiển thị.
const dateColumn: Partial<ColDef<PurchaseOrderGridRow>> = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 175,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
};

/** Cột lưới danh sách Đơn mua hàng (theo ảnh MISA). */
export const purchaseOrderColumns: ColDef<PurchaseOrderGridRow>[] = [
  {
    field: 'status',
    headerName: 'Tình trạng',
    width: 130,
    valueFormatter: (p) =>
      p.data?.totalLabel ?? (p.value ? PURCHASE_ORDER_STATUS_LABEL[p.value as PurchaseOrderStatus] : ''),
    filterValueGetter: (p) => (p.data ? PURCHASE_ORDER_STATUS_LABEL[p.data.status] : ''),
  },
  { field: 'orderDate', headerName: 'Ngày đơn hàng', ...dateColumn },
  { field: 'orderNo', headerName: 'Số đơn hàng', width: 140 },
  { field: 'deliveryDate', headerName: 'Ngày giao hàng', ...dateColumn },
  { field: 'supplierName', headerName: 'Nhà cung cấp', flex: 1, minWidth: 220 },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 220 },
  {
    field: 'totalAmount',
    headerName: 'Giá trị đơn hàng',
    width: 150,
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueFormatter: (p) => fmtNumber(p.value as number),
  },
  { field: 'cukcukNo', headerName: 'Số chứng từ CUKCUK', width: 190 },
];
