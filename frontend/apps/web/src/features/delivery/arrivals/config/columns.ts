import type { ColDef } from 'ag-grid-community';
import { ARRIVAL_STATUS_LABELS, type Arrival } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

export type ArrivalRow = Arrival & { totalLabel?: string };

const date = {
  width: 115,
  cellDataType: 'dateString',
  valueFormatter: (p: { value: unknown }) => fmtDate(p.value as string | null),
};
const quantity = {
  width: 90,
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number),
};

export const arrivalColumns: ColDef<ArrivalRow>[] = [
  {
    colId: 'status',
    headerName: 'Tình trạng',
    width: 170,
    valueGetter: (p) => {
      if (!p.data || p.data.totalLabel) return p.data?.totalLabel;
      return `${ARRIVAL_STATUS_LABELS[p.data.status]}${p.data.overdue ? ' (quá hẹn)' : ''}`;
    },
    cellClass: (p) =>
      p.node.rowPinned ? '' : p.data?.overdue ? 'stock-danger' : `arrival-${p.data?.status}`,
  },
  { field: 'expectedDate', headerName: 'Ngày dự kiến', ...date },
  { field: 'itemCode', headerName: 'Mã hàng', width: 130 },
  { field: 'itemName', headerName: 'Tên hàng', width: 200 },
  { field: 'unit', headerName: 'ĐVT', width: 70 },
  { field: 'quantity', headerName: 'SL đặt', ...quantity },
  { field: 'receivedQuantity', headerName: 'Đã về', ...quantity },
  {
    colId: 'remaining',
    headerName: 'Còn thiếu',
    ...quantity,
    valueGetter: (p) =>
      p.data && !p.data.totalLabel && p.data.quantity !== null
        ? Math.max(p.data.quantity - p.data.receivedQuantity, 0)
        : null,
  },
  { field: 'arrivedDate', headerName: 'Ngày về', ...date },
  { field: 'confirmedBy', headerName: 'Người xác nhận', width: 135 },
  { field: 'orderNo', headerName: 'Số đơn mua', width: 125 },
  { field: 'orderDate', headerName: 'Ngày đặt', ...date },
  { field: 'supplierName', headerName: 'Nhà cung cấp', width: 230 },
  { field: 'receiptNos', headerName: 'Phiếu nhập', flex: 1, minWidth: 140 },
];
