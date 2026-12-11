import { AUDIT_ACTION_LABELS, type AuditEntry } from '@foodland/shared';
import type { ColDef } from 'ag-grid-community';
import dayjs from '@/shared/lib/dayjs';

export type AuditRow = AuditEntry & { totalLabel?: string };

export const formatAt = (at: string) => (at ? dayjs(at).format('DD/MM/YYYY HH:mm') : '');

/** Lưới giữ mỗi dòng một hàng; nội dung nhiều dòng xem đầy đủ ở khung bên dưới. */
export const oneLine = (text: string | undefined) => (text ?? '').split('\n').join('  ');

export const auditColumns: ColDef<AuditRow>[] = [
  { field: 'userName', headerName: 'Tên người dùng', width: 125, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  {
    field: 'at',
    headerName: 'Thời gian',
    width: 140,
    valueFormatter: (p) => formatAt(p.value as string),
    filterValueGetter: (p) => formatAt(p.data?.at ?? ''),
  },
  { field: 'object', headerName: 'Đối tượng thao tác', width: 220, tooltipField: 'object' },
  {
    colId: 'action',
    headerName: 'Hành động',
    width: 105,
    valueGetter: (p) => (p.data?.action ? AUDIT_ACTION_LABELS[p.data.action] : ''),
  },
  { field: 'reference', headerName: 'Tham chiếu', width: 200, valueFormatter: (p) => oneLine(p.value as string) },
  { field: 'detail', headerName: 'Mô tả chi tiết', flex: 1, minWidth: 180, valueFormatter: (p) => oneLine(p.value as string) },
  { field: 'computer', headerName: 'Tên máy tính', width: 130 },
  { field: 'ip', headerName: 'Địa chỉ IP', width: 112 },
];
