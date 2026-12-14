import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import { decreaseValueOf, uid, type ToolDecreaseCandidate, type ToolDecreaseLine } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';

export type DecreaseRow = ToolDecreaseLine & { totalLabel?: string };

/** CCDC chưa khai đơn vị sử dụng vẫn ghi giảm được; hiện nhãn này thay cho ô trống. */
export const NO_UNIT = '(Chưa khai đơn vị)';
export const unitLabel = (name: string) => name || NO_UNIT;

export const lineOfCandidate = (c: ToolDecreaseCandidate, quantity = 1): ToolDecreaseLine => ({
  id: uid(),
  toolId: c.toolId,
  code: c.code,
  name: c.name,
  departmentCode: c.departmentCode,
  departmentName: c.departmentName,
  quantityInUse: c.quantityInUse,
  quantity: Math.min(quantity, c.quantityInUse),
  remainingValue: 0,
});

/**
 * Điền lại tên, số đang dùng và giá trị còn lại của từng dòng (dòng sau tính trên phần còn lại sau dòng trước, giống mock).
 * Dòng chưa chọn được CCDC thì giữ nguyên.
 */
export function repriceLines(lines: ToolDecreaseLine[], candidates: ToolDecreaseCandidate[]): ToolDecreaseLine[] {
  const left = new Map<string, { remaining: number; quantity: number }>();
  return lines.map((line) => {
    const c = candidates.find((x) => x.toolId === line.toolId && x.departmentCode === line.departmentCode);
    if (!c) return { ...line, remainingValue: 0 };
    const state = left.get(c.toolId) ?? { remaining: c.toolRemaining, quantity: c.toolQuantityLeft };
    const quantity = Number(line.quantity) || 0;
    const value = decreaseValueOf(state.remaining, state.quantity, quantity);
    left.set(c.toolId, { remaining: state.remaining - value, quantity: state.quantity - quantity });
    return { ...line, code: c.code, name: c.name, departmentName: c.departmentName, quantityInUse: c.quantityInUse, remainingValue: value };
  });
}

const money = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const right = { type: 'rightAligned', valueFormatter: money } as const;
const label = (p: ValueFormatterParams) => (p.data as { totalLabel?: string })?.totalLabel ?? (p.value as string);

/** Lưới chi tiết của "Ghi giảm CCDC" (ảnh MISA 14/12/2026). */
export function decreaseColumns(candidates: ToolDecreaseCandidate[]): ColDef<DecreaseRow>[] {
  const codes = [...new Set(candidates.map((c) => c.code))];
  const editable = (p: { node: { rowPinned?: unknown } }) => !p.node.rowPinned;
  return [
    { field: 'code', headerName: 'Mã CCDC', width: 130, editable, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: codes }, valueFormatter: label },
    { field: 'name', headerName: 'Tên CCDC', width: 240, editable: false },
    {
      field: 'departmentName',
      headerName: 'Đơn vị sử dụng',
      width: 200,
      editable,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: (p: { data: DecreaseRow }) => ({ values: candidates.filter((c) => c.code === p.data.code).map((c) => unitLabel(c.departmentName)) }),
      valueFormatter: (p) => (p.node?.rowPinned ? '' : unitLabel(p.value as string)),
    },
    { field: 'quantityInUse', headerName: 'Số lượng đang dùng', width: 150, editable: false, ...right },
    { field: 'quantity', headerName: 'Số lượng ghi giảm', width: 150, editable, cellEditor: 'agNumberCellEditor', cellEditorParams: { min: 0 }, ...right },
    { field: 'remainingValue', headerName: 'Giá trị còn lại của CCDC ghi giảm', flex: 1, minWidth: 210, editable: false, ...right },
  ];
}
