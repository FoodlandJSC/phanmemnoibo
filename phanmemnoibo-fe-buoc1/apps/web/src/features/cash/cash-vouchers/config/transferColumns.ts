import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import { bankTransferTotalOf, type BankTransferLine } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';

export type TransferLineRow = BankTransferLine & { totalLabel?: string };

/** Tab "1. Chi tiết" của Chuyển tiền nội bộ theo ảnh MISA: Diễn giải, TK Nợ, TK Có, Số tiền, Công trình. */
export function transferColumns(editable: boolean): ColDef<TransferLineRow>[] {
  const text = (field: keyof BankTransferLine, headerName: string, width: number): ColDef<TransferLineRow> => ({ field, headerName, width, editable });
  return [
    { ...text('description', 'Diễn giải', 320), valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
    text('debitAccount', 'TK Nợ', 110),
    text('creditAccount', 'TK Có', 110),
    {
      field: 'amount',
      headerName: 'Số tiền',
      width: 150,
      type: 'rightAligned',
      editable: (p) => editable && !p.node.rowPinned,
      cellEditor: 'agNumberCellEditor',
      cellEditorParams: { min: 0 },
      valueFormatter: (p: ValueFormatterParams) => fmtNumber(p.value as number | null),
    },
    { ...text('project', 'Công trình', 200), flex: 1 },
  ];
}

export const transferTotalRow = (lines: BankTransferLine[]): TransferLineRow[] => [
  { id: '__total__', totalLabel: `Số dòng = ${lines.length}`, description: '', debitAccount: '', creditAccount: '', amount: bankTransferTotalOf(lines), project: '' },
];
