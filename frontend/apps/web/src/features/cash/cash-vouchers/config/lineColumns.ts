import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import { cashTotalOf, createEmptyCashLine, type CashLine, type CashMethod } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';

export type CashLineRow = CashLine & { totalLabel?: string };
type Column = ColDef<CashLineRow>;

const text = (field: keyof CashLine, headerName: string, editable: boolean, width = 130): Column => ({
  field,
  headerName,
  width,
  editable,
});

/** Tab "1. Hạch toán" theo ảnh MISA. Đối tượng gõ mã; tên đối tượng điền theo. */
export function cashLineColumns(editable: boolean, method: CashMethod = 'cash', flowCodes: string[] = [], statCodes: string[] = []): Column[] {
  // Chọn từ danh mục Mục thu/chi, Mã thống kê; để trống được.
  const pick = (values: string[]): Partial<Column> => ({ cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['', ...values] } });
  const columns: Column[] = [
    { ...text('description', 'Diễn giải', editable, 260), pinned: 'left', valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
    text('debitAccount', 'TK Nợ', editable, 90),
    text('creditAccount', 'TK Có', editable, 90),
    {
      field: 'amount',
      headerName: 'Số tiền',
      width: 130,
      editable,
      type: 'rightAligned',
      cellEditor: 'agNumberCellEditor',
      cellEditorParams: { min: 0 },
      valueFormatter: (p: ValueFormatterParams) => fmtNumber(p.value as number | null),
    },
    text('partnerCode', 'Đối tượng', editable, 120),
    { field: 'partnerName', headerName: 'Tên đối tượng', width: 220, editable: false },
    text('bankAccount', 'TK ngân hàng', editable),
    text('department', 'Đơn vị', editable),
    text('project', 'Công trình', editable),
    text('salesOrder', 'Đơn đặt hàng', editable),
    text('salesContract', 'Hợp đồng bán', editable),
    { ...text('incomeExpenseItem', 'Mục thu/chi', editable), ...pick(flowCodes) },
    text('loanNo', 'Số khế ước', editable),
    { ...text('statCode', 'Mã thống kê', editable), ...pick(statCodes) },
  ];
  // Phiếu tiền gửi không có cột "TK ngân hàng" (ảnh MISA: tài khoản đã chọn ở "Nộp vào TK").
  return method === 'bank' ? columns.filter((c) => c.field !== 'bankAccount') : columns;
}

export function cashTotalRow(lines: CashLine[]): CashLineRow[] {
  return [{ ...createEmptyCashLine(), id: '__total__', totalLabel: `Số dòng = ${lines.length}`, amount: cashTotalOf(lines) }];
}
