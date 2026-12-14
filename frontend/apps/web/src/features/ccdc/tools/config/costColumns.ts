import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import type { CostAllocationItem, CostDistribution, CostJournalLine } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';

export type CostItemRow = CostAllocationItem & { id: string; totalLabel?: string; total: number };
export type CostDistributionRow = CostDistribution & { code: string; name: string; cost: number; amount: number; totalLabel?: string };
export type CostJournalRow = CostJournalLine & { departmentName?: string; totalLabel?: string };

const money = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const right = { type: 'rightAligned', valueFormatter: money } as const;
const label = (p: ValueFormatterParams) => (p.data as { totalLabel?: string })?.totalLabel ?? (p.value as string);

/** Tab "1. Xác định mức chi phí": chỉ sửa được "Số tiền PB CCDC đang dùng". */
export function costItemColumns(editable: boolean): ColDef<CostItemRow>[] {
  return [
    { field: 'code', headerName: 'Mã CCDC', width: 130, valueFormatter: label },
    { field: 'name', headerName: 'Tên CCDC', width: 260 },
    { field: 'typeName', headerName: 'Loại CCDC', width: 190 },
    { field: 'total', headerName: 'Tổng số tiền phân bổ', width: 180, ...right },
    {
      field: 'amountInUse',
      headerName: 'Số tiền PB CCDC đang dùng',
      width: 210,
      ...right,
      editable: (p) => editable && !p.node.rowPinned,
      cellEditor: 'agNumberCellEditor',
      cellEditorParams: { min: 0 },
      // Đặt cellClass thì mất lớp canh phải của `type`, nên ghi lại cả hai.
      cellClass: editable ? ['ag-right-aligned-cell', 'cell-editable'] : 'ag-right-aligned-cell',
    },
    { field: 'decreasedValue', headerName: 'Giá trị còn lại của CCDC giảm', flex: 1, minWidth: 230, ...right },
  ];
}

/** Tab "2. Phân bổ" (AG Grid Community không gộp nhóm được nên xếp theo mã CCDC). */
export function costDistributionColumns(editable: boolean, departmentCodes: string[], accounts: string[], expenseItems: string[]): ColDef<CostDistributionRow>[] {
  const edit = { editable: (p: { node: { rowPinned?: unknown } }) => editable && !p.node.rowPinned };
  const pick = (values: string[]) => ({ ...edit, cellEditor: 'agSelectCellEditor', cellEditorParams: { values } });
  return [
    { field: 'code', headerName: 'Mã CCDC', width: 130, valueFormatter: label },
    { field: 'name', headerName: 'Tên CCDC', width: 210 },
    { field: 'cost', headerName: 'Chi phí phân bổ', width: 140, ...right },
    { field: 'objectCode', headerName: 'Đối tượng phân bổ', width: 160, ...pick(departmentCodes) },
    { field: 'objectName', headerName: 'Tên đối tượng phân bổ', width: 220 },
    { field: 'rate', headerName: 'Tỷ lệ (%)', width: 110, ...right, ...edit, cellEditor: 'agNumberCellEditor', cellEditorParams: { min: 0, max: 100 } },
    { field: 'amount', headerName: 'Số tiền', width: 130, ...right },
    { field: 'expenseAccount', headerName: 'TK chi phí', width: 110, ...pick(accounts) },
    { field: 'expenseItem', headerName: 'Khoản mục CP', flex: 1, minWidth: 160, ...pick(['', ...expenseItems]) },
  ];
}

const blank = (colId: string, headerName: string, width = 150): ColDef<CostJournalRow> => ({ colId, headerName, width, valueGetter: () => '' });

/** Tab "3. Hạch toán" tự tính từ tab 2. Bỏ cột "Đối tượng THCP", "Công trình" vì công ty không dùng `[GIẢ ĐỊNH]`. */
export const costJournalColumns: ColDef<CostJournalRow>[] = [
  { field: 'description', headerName: 'Diễn giải', width: 280, valueFormatter: label },
  { field: 'debitAccount', headerName: 'TK Nợ', width: 90 },
  { field: 'creditAccount', headerName: 'TK Có', width: 90 },
  { field: 'amount', headerName: 'Số tiền', width: 140, ...right },
  blank('debitObject', 'Đối tượng Nợ'),
  blank('debitObjectName', 'Tên đối tượng Nợ', 180),
  blank('creditObject', 'Đối tượng Có'),
  blank('creditObjectName', 'Tên đối tượng Có', 180),
  { field: 'expenseItem', headerName: 'Khoản mục CP', width: 140 },
  { field: 'departmentCode', headerName: 'Đơn vị', width: 110 },
  blank('salesOrder', 'Đơn đặt hàng', 130),
  blank('salesContract', 'Hợp đồng bán', 130),
  blank('unreasonable', 'CP không hợp lý', 140),
  { field: 'statCode', headerName: 'Mã thống kê', width: 130 },
];
