import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import type { ToolAllocation, ToolDescription, ToolSource, ToolUsage } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

const money = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const number = { type: 'rightAligned', cellEditor: 'agNumberCellEditor', cellEditorParams: { min: 0 }, valueFormatter: money } as const;
const pick = (values: string[]) => ({ cellEditor: 'agSelectCellEditor', cellEditorParams: { values } });

/** Tab "1. Đơn vị sử dụng": chọn mã đơn vị, tên điền theo. */
export function usageColumns(editable: boolean, departmentCodes: string[]): ColDef<ToolUsage>[] {
  return [
    { field: 'departmentCode', headerName: 'Mã đơn vị', width: 180, editable, ...pick(departmentCodes) },
    { field: 'departmentName', headerName: 'Tên đơn vị', width: 320, editable: false },
    { field: 'quantity', headerName: 'Số lượng', flex: 1, minWidth: 160, editable, ...number },
  ];
}

/** Tab "2. Thiết lập phân bổ" (cũng là khung chi tiết của danh sách Ghi tăng). */
export function allocationColumns(editable: boolean, departmentCodes: string[] = [], accounts: string[] = [], expenseItems: string[] = []): ColDef<ToolAllocation>[] {
  return [
    { field: 'objectCode', headerName: 'Đối tượng phân bổ', width: 180, editable, ...pick(departmentCodes) },
    { field: 'objectName', headerName: 'Tên đối tượng phân bổ', width: 260, editable: false },
    { field: 'rate', headerName: 'Tỷ lệ PB (%)', width: 130, editable, ...number },
    { field: 'expenseAccount', headerName: 'TK chi phí', width: 130, editable, ...pick(accounts) },
    { field: 'expenseItem', headerName: 'Khoản mục chi phí', flex: 1, minWidth: 200, editable, ...pick(['', ...expenseItems]) },
  ];
}

/** Tab "3. Mô tả chi tiết". */
export function descriptionColumns(editable: boolean): ColDef<ToolDescription>[] {
  return [
    { field: 'description', headerName: 'Mô tả', flex: 1, minWidth: 360, editable },
    { field: 'serialNo', headerName: 'Số hiệu', width: 320, editable },
  ];
}

/** Tab "4. Nguồn gốc hình thành". */
export const sourceColumns: ColDef<ToolSource>[] = [
  { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 130, valueFormatter: (p) => fmtDate(p.value as string | null) },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130 },
  { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 240 },
  { field: 'debitAccount', headerName: 'TK Nợ', width: 100 },
  { field: 'creditAccount', headerName: 'TK Có', width: 100 },
  { field: 'amount', headerName: 'Số tiền', width: 150, type: 'rightAligned', valueFormatter: money },
];
