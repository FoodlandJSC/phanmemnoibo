import type { ColDef, ValueFormatterParams, ValueSetterParams } from 'ag-grid-community';
import type { ToolBulkRow } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';

const money = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const number = { type: 'rightAligned', cellEditor: 'agNumberCellEditor', cellEditorParams: { min: 0 }, valueFormatter: money } as const;

/**
 * Lưới trên của "Ghi tăng CCDC hàng loạt". Thứ tự cột như ảnh MISA (Mã, Tên, Loại, Nhóm, Lý do, ĐVT, ...);
 * các cột sau ĐVT không có trong ảnh (bị cắt) nên lấy từ form Ghi tăng một CCDC `[GIẢ ĐỊNH]`.
 */
export function bulkColumns(types: { id: string; name: string }[], accounts: string[]): ColDef<ToolBulkRow>[] {
  return [
    { field: 'code', headerName: 'Mã CCDC', width: 140, pinned: 'left' },
    { field: 'name', headerName: 'Tên CCDC', width: 220, pinned: 'left' },
    {
      field: 'typeId',
      headerName: 'Loại CCDC',
      width: 190,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: ['', ...types.map((t) => t.name)] },
      // Ô hiển thị và chọn theo tên, dữ liệu lưu id.
      valueGetter: (p) => types.find((t) => t.id === p.data?.typeId)?.name ?? '',
      valueSetter: (p: ValueSetterParams<ToolBulkRow>) => {
        p.data.typeId = types.find((t) => t.name === p.newValue)?.id ?? null;
        return true;
      },
    },
    { field: 'groupName', headerName: 'Nhóm CCDC', width: 150 },
    { field: 'reason', headerName: 'Lý do ghi tăng', width: 190 },
    { field: 'unit', headerName: 'ĐVT', width: 80 },
    { field: 'quantity', headerName: 'Số lượng', width: 110, ...number },
    { field: 'unitPrice', headerName: 'Đơn giá', width: 130, ...number },
    { field: 'amount', headerName: 'Thành tiền', width: 140, ...number },
    { field: 'periods', headerName: 'Số kỳ PB', width: 100, ...number, cellEditorParams: { min: 1, precision: 0 } },
    { field: 'periodAmount', headerName: 'Số tiền PB hàng kỳ', width: 160, ...number },
    { field: 'pendingAccount', headerName: 'TK chờ PB', width: 110, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: accounts } },
    {
      field: 'recordDate',
      headerName: 'Ngày ghi tăng',
      width: 140,
      cellEditor: 'agDateStringCellEditor',
      valueFormatter: (p) => fmtDate(p.value as string | null),
      valueSetter: (p: ValueSetterParams<ToolBulkRow>) => {
        p.data.recordDate = p.newValue ? dayjs(p.newValue as string).format(ISO_DATE) : p.data.recordDate;
        return true;
      },
    },
    { field: 'voucherNo', headerName: 'Số CT ghi tăng', width: 140 },
  ];
}
