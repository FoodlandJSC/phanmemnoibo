import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import { cashCountActual, cashCountDenominationAmount, createDefaultDenominations, type CashCountDenomination } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type DenominationRow = CashCountDenomination & { totalLabel?: string };

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);

/** Cột tab "1. Kiểm kê thực tế" theo ảnh MISA: Mệnh giá, Số lượng (Tờ), Số tiền, Diễn giải. Số tiền tự tính `[GIẢ ĐỊNH]`. */
export function denominationColumns(editable: boolean): ColDef<DenominationRow>[] {
  const numeric = (min: number): Partial<ColDef<DenominationRow>> => ({
    type: 'rightAligned',
    editable: (p) => editable && !p.node.rowPinned,
    cellEditor: 'agNumberCellEditor',
    cellEditorParams: { min },
  });
  return [
    {
      field: 'denomination',
      headerName: 'Mệnh giá',
      width: 150,
      ...numeric(0),
      valueFormatter: (p) => p.data?.totalLabel ?? fmtNumber(p.value as number | null),
    },
    { field: 'quantity', headerName: 'Số lượng (Tờ)', width: 150, ...numeric(0), valueFormatter: number },
    { field: 'amount', headerName: 'Số tiền', width: 150, type: 'rightAligned', editable: false, valueFormatter: number },
    { field: 'note', headerName: 'Diễn giải', flex: 1, minWidth: 260, editable: (p) => editable && !p.node.rowPinned },
  ];
}

export const createDenominationRow = (): CashCountDenomination => ({ ...createDefaultDenominations()[0]!, denomination: 0 });

/** Sửa số lượng hoặc mệnh giá thì tính lại số tiền. */
export const withAmount = (row: CashCountDenomination): CashCountDenomination => ({
  ...row,
  denomination: Number(row.denomination) || 0,
  quantity: Number(row.quantity) || 0,
  amount: cashCountDenominationAmount(row),
});

export function denominationTotalRow(rows: CashCountDenomination[]): DenominationRow[] {
  return [
    {
      id: '__total__',
      totalLabel: `Số dòng = ${rows.length}`,
      denomination: 0,
      quantity: rows.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0),
      amount: cashCountActual(rows),
      note: '',
    },
  ];
}
