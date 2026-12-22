import type { ColDef } from 'ag-grid-community';
import { AUDIT_ACTION_LABELS, type AuditEntry } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import { fmtDateTime } from '@/shared/lib/format';
import { useSalesOrderHistory } from '../hooks/useSalesOrders';

const DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const columns: ColDef<AuditEntry>[] = [
  { field: 'at', headerName: 'Thời gian', width: 150, valueFormatter: (p) => fmtDateTime(p.value as string) },
  { field: 'userName', headerName: 'Người thực hiện', width: 180 },
  { field: 'action', headerName: 'Thao tác', width: 90, valueFormatter: (p) => AUDIT_ACTION_LABELS[p.value as keyof typeof AUDIT_ACTION_LABELS] ?? String(p.value) },
  // Nội dung nhiều dòng: "số lượng 5 → 10" cho từng mặt hàng.
  { field: 'detail', headerName: 'Nội dung', flex: 1, minWidth: 360, wrapText: true, autoHeight: true, cellStyle: { whiteSpace: 'pre-line', lineHeight: '20px', padding: '4px 8px' } },
  { field: 'computer', headerName: 'Máy tính', width: 160 },
];

/** Tab "Lịch sử": đơn lúc đầu đặt gì, mỗi lần sửa đổi gì, ai sửa. */
export function OrderHistory({ orderId }: { orderId: string | null }) {
  const history = useSalesOrderHistory(orderId);
  return (
    <DataGrid<AuditEntry>
      rowData={history.data ?? []}
      columnDefs={columns}
      defaultColDef={DEFAULT_COL_DEF}
      getRowId={(p) => String(p.data.id)}
      loading={history.isFetching}
    />
  );
}
