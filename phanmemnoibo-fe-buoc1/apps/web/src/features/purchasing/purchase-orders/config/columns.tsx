import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import {
  PURCHASE_ORDER_STATUS_LABEL,
  type PurchaseOrderStatus,
  type PurchaseOrderSummary,
} from '@foodland/shared';
import { Tag } from '@/shared/ui';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

function StatusCell({ value }: ICellRendererParams<PurchaseOrderSummary, PurchaseOrderStatus>) {
  if (!value) return null;
  return (
    <Tag color={value === 'completed' ? 'success' : 'warning'} style={{ marginInlineEnd: 0 }}>
      {PURCHASE_ORDER_STATUS_LABEL[value]}
    </Tag>
  );
}

// Giá trị là chuỗi yyyy-mm-dd: để bộ lọc ngày so sánh trên giá trị gốc, chỉ định dạng khi hiển thị.
const dateColumn: Partial<ColDef<PurchaseOrderSummary>> = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 175,
};

/** Cột lưới danh sách Đơn mua hàng (theo ảnh MISA). */
export const purchaseOrderColumns: ColDef<PurchaseOrderSummary>[] = [
  {
    field: 'status',
    headerName: 'Tình trạng',
    width: 130,
    cellRenderer: StatusCell,
    valueFormatter: (p) => (p.value ? PURCHASE_ORDER_STATUS_LABEL[p.value as PurchaseOrderStatus] : ''),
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
];

export const purchaseOrderGridDefaultColDef: ColDef = {};
