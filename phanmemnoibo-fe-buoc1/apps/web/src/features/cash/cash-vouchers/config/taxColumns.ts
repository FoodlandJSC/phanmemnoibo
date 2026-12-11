import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import { cashTotalOf, createEmptyCashLine, type CashLine } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import type { CashLineRow } from './lineColumns';

type Column = ColDef<CashLineRow>;
const money = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);

const numeric = (field: keyof CashLine, headerName: string, width: number, editable: boolean): Column => ({
  field,
  headerName,
  width,
  type: 'rightAligned',
  editable: (p) => editable && !p.node.rowPinned,
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: money,
});

/** Nhóm HHDV mua vào 1 đến 5 (`purchase_goods_group`); tên từng nhóm chưa có nên chỉ hiện số `[CHƯA RÕ]`. */
export const PURCHASE_GOODS_GROUPS = ['1', '2', '3', '4', '5'];

/**
 * Tab "2. Thuế" của phiếu chi, ủy nhiệm chi, séc (ảnh MISA 07/12/2026): hóa đơn đầu vào của khoản chi, nằm trên cùng các dòng
 * với tab "1. Hạch toán". Mã NCC gõ mã, tên và mã số thuế điền theo.
 */
export function cashTaxColumns(editable: boolean): Column[] {
  return [
    { field: 'description', headerName: 'Diễn giải', width: 260, pinned: 'left', editable, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
    { field: 'vatAccount', headerName: 'TK thuế GTGT', width: 120, editable },
    numeric('vatAmount', 'Tiền thuế GTGT', 140, editable),
    numeric('vatRate', '% thuế GTGT', 120, editable),
    numeric('preTaxAmount', 'Giá trị HHDV chưa thuế', 180, editable),
    {
      field: 'invoiceDate',
      headerName: 'Ngày hóa đơn',
      width: 140,
      editable,
      cellEditor: 'agDateStringCellEditor',
      valueFormatter: (p) => (p.data?.totalLabel ? '' : fmtDate((p.value as string) || null)),
      valueSetter: (p) => {
        const value = p.newValue ? dayjs(p.newValue as string).format(ISO_DATE) : '';
        if (value === p.data.invoiceDate) return false;
        p.data.invoiceDate = value;
        return true;
      },
    },
    { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 130, editable },
    { field: 'purchaseGoodsGroup', headerName: 'Nhóm HHDV mua vào', width: 170, editable, cellEditor: 'agSelectCellEditor', cellEditorParams: { values: ['', ...PURCHASE_GOODS_GROUPS] } },
    { field: 'vendorCode', headerName: 'Mã NCC', width: 130, editable },
    { field: 'vendorName', headerName: 'Tên NCC', width: 220, editable: false },
    { field: 'vendorTaxCode', headerName: 'Mã số thuế NCC', flex: 1, minWidth: 160, editable: false },
  ];
}

/** Dòng tổng của tab thuế: tổng tiền thuế và giá trị chưa thuế. */
export function cashTaxTotalRow(lines: CashLine[]): CashLineRow[] {
  return [
    {
      ...createEmptyCashLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      amount: cashTotalOf(lines),
      vatAmount: lines.reduce((sum, l) => sum + (Number(l.vatAmount) || 0), 0),
      preTaxAmount: lines.reduce((sum, l) => sum + (Number(l.preTaxAmount) || 0), 0),
    },
  ];
}
