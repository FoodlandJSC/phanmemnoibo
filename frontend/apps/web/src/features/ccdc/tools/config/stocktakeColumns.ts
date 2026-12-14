import type { ColDef, ColGroupDef, ValueFormatterParams } from 'ag-grid-community';
import { stocktakeDifference, stocktakeGood, TOOL_STOCKTAKE_ACTION_LABEL, type ToolStocktakeLine, type ToolStocktakeMember } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';
import { unitLabel } from './decreaseRows';

export type StocktakeRow = ToolStocktakeLine & { totalLabel?: string };

const money = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const right = { type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: money } as const;
const label = (p: ValueFormatterParams) => (p.data as { totalLabel?: string })?.totalLabel ?? (p.value as string);
const typed = { cellEditor: 'agNumberCellEditor', cellEditorParams: { min: 0 } } as const;

/** Lưới "1. Công cụ dụng cụ" của Kiểm kê (ảnh MISA 14/12/2026). Chỉ sửa được các ô trắng của MISA. */
export function stocktakeColumns(editable: boolean): (ColDef<StocktakeRow> | ColGroupDef<StocktakeRow>)[] {
  const can = (p: { node: { rowPinned?: unknown } }) => editable && !p.node.rowPinned;
  // Đặt cellClass thì mất lớp canh phải của `type`, nên ghi lại cả hai.
  const edit = {
    editable: can,
    cellClass: (p: { node: { rowPinned?: unknown } }) => (editable && !p.node.rowPinned ? ['ag-right-aligned-cell', 'cell-editable'] : 'ag-right-aligned-cell'),
  };
  return [
    { field: 'code', headerName: 'Mã CCDC', width: 140, valueFormatter: label },
    { field: 'name', headerName: 'Tên CCDC', width: 240 },
    { field: 'departmentName', headerName: 'Đơn vị sử dụng', width: 200, valueFormatter: (p) => (p.node?.rowPinned ? '' : unitLabel(p.value as string)) },
    { field: 'unit', headerName: 'ĐVT', width: 80 },
    {
      headerName: 'Số lượng',
      headerClass: 'header-center',
      children: [
        { field: 'bookQuantity', headerName: 'Trên sổ kế toán', width: 140, ...right },
        { field: 'counted', headerName: 'Kiểm kê', width: 120, ...right, ...typed, ...edit },
        { colId: 'difference', headerName: 'Chênh lệch', width: 120, ...right, valueGetter: (p) => (p.data ? stocktakeDifference(p.data) : 0) },
      ],
    },
    {
      headerName: 'Chất lượng hiện thời',
      headerClass: 'header-center',
      children: [
        { colId: 'good', headerName: 'Số lượng tốt', width: 130, ...right, valueGetter: (p) => (p.data ? stocktakeGood(p.data) : 0) },
        { field: 'bad', headerName: 'Số lượng hỏng', width: 130, ...right, ...typed, ...edit },
      ],
    },
    {
      headerName: 'Xử lý',
      headerClass: 'header-center',
      children: [
        {
          field: 'action',
          headerName: 'Kiến nghị xử lý',
          width: 150,
          cellEditor: 'agSelectCellEditor',
          cellEditorParams: { values: Object.keys(TOOL_STOCKTAKE_ACTION_LABEL) },
          refData: TOOL_STOCKTAKE_ACTION_LABEL,
          editable: can,
          cellClass: (p: { node: { rowPinned?: unknown } }) => (editable && !p.node.rowPinned ? 'cell-editable' : ''),
          valueFormatter: (p) => (p.node?.rowPinned ? '' : TOOL_STOCKTAKE_ACTION_LABEL[p.value as keyof typeof TOOL_STOCKTAKE_ACTION_LABEL] ?? ''),
        },
        { field: 'handledQuantity', headerName: 'Số lượng xử lý', width: 130, ...right, ...typed, ...edit },
        { field: 'note', headerName: 'Ghi chú', flex: 1, minWidth: 200, editable: can, cellClass: (p: { node: { rowPinned?: unknown } }) => (editable && !p.node.rowPinned ? 'cell-editable' : '') },
      ],
    },
  ];
}

/** Tab "Thành viên tham gia". */
export const memberColumns: ColDef<ToolStocktakeMember>[] = [
  { field: 'name', headerName: 'Họ tên', width: 260 },
  { field: 'title', headerName: 'Chức danh', width: 220 },
  { field: 'representative', headerName: 'Đại diện', flex: 1, minWidth: 260 },
];
