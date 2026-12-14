import type { ColDef, ValueFormatterParams, ValueSetterParams } from 'ag-grid-community';
import { fmtNumber } from '@/shared/lib/format';

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);

/** Đối tượng đã nhập chi tiết thì số dư tính từ chi tiết, không gõ ở đây. */
export const hasDetail = (row: unknown) => {
  const r = row as { details?: unknown[]; invoices?: unknown[] } | undefined;
  return Boolean(r?.details?.length || r?.invoices?.length);
};

/** Cột Dư Nợ, Dư Có; `editable` dùng ở hộp nhập số dư. */
export function amountColumn<T>(field: 'debit' | 'credit', editable = false): ColDef<T> {
  return {
    colId: field,
    field: field as ColDef<T>['field'],
    headerName: field === 'debit' ? 'Dư Nợ' : 'Dư Có',
    width: 160,
    type: 'rightAligned',
    filter: 'agNumberColumnFilter',
    valueFormatter: number,
    ...(editable
      ? {
          editable: (p) => !p.node.rowPinned && !hasDetail(p.data),
          cellEditor: 'agNumberCellEditor',
          cellEditorParams: { min: 0 },
          cellClass: (p) => (p.node.rowPinned || hasDetail(p.data) ? 'ag-right-aligned-cell' : 'ag-right-aligned-cell cell-editable'),
          // Xóa trống ô số thì coi là 0.
          valueSetter: (p: ValueSetterParams<T>) => {
            (p.data as Record<string, unknown>)[field] = Number(p.newValue ?? 0);
            return true;
          },
        }
      : {}),
  };
}

export const sumOf = <T extends { debit: number; credit: number }>(rows: T[]) => ({
  debit: rows.reduce((s, r) => s + r.debit, 0),
  credit: rows.reduce((s, r) => s + r.credit, 0),
});
