import { createElement } from 'react';
import type { ColDef, ICellRendererParams, ValueFormatterParams } from 'ag-grid-community';
import {
  computeReturnTotals,
  createEmptyReturnLine,
  type ItemRow,
  type PurchaseReturnLine,
  type ReturnSettlement,
} from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { expiryDateColumn } from '@/shared/grid';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type ReturnLineRow = PurchaseReturnLine & { totalLabel?: string };
type Column = ColDef<ReturnLineRow>;
type Field = keyof PurchaseReturnLine;

export interface ReturnColumnOptions {
  editable: boolean;
  isStockOut: boolean;
  settlement: ReturnSettlement;
  items?: ItemRow[];
  onAddItem?: (lineId: string) => void;
  warehouseCodes?: string[];
  onPickLot?: (lineId: string) => void;
}

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const money = (field: Field, headerName: string, editable = false, width = 130): Column => ({
  field,
  headerName,
  width,
  editable,
  type: 'rightAligned',
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: number,
});
const text = (field: Field, headerName: string, editable: boolean, width = 130): Column => ({ field, headerName, width, editable });
const date = (field: Field, headerName: string): Column => ({
  field,
  headerName,
  width: 160,
  editable: false,
  valueFormatter: (p) => fmtDate(p.value as string | null),
});

function itemColumns({ editable, items = [], onAddItem }: ReturnColumnOptions): Column[] {
  return [
    {
      field: 'itemCode',
      headerName: 'Mã hàng',
      width: 150,
      pinned: 'left',
      editable,
      ...itemLookup(items, onAddItem),
      valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string),
    },
    { field: 'itemName', headerName: 'Tên hàng', width: 210, pinned: 'left', editable: false },
  ];
}

/** Dòng lấy từ chứng từ mua thì kho và phiếu nhập cố định theo chứng từ đó. */
function stockColumns({ editable, warehouseCodes = [], onPickLot }: ReturnColumnOptions): Column[] {
  return [
    {
      field: 'warehouseCode',
      headerName: 'Kho',
      width: 100,
      editable: (p) => editable && !p.data?.purchaseVoucherLineId,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: warehouseCodes },
    },
    {
      field: 'receiptNo',
      headerName: 'Số phiếu nhập',
      width: 160,
      editable: false,
      cellRenderer: (p: ICellRendererParams<ReturnLineRow>) => {
        const line = p.data;
        if (!line || p.node.rowPinned) return null;
        if (!editable || !line.itemCode || line.purchaseVoucherLineId) return line.receiptNo;
        return createElement(
          'button',
          { type: 'button', className: 'grid-pick-lot', onClick: () => onPickLot?.(line.id) },
          line.receiptNo || 'Chọn phiếu nhập...',
        );
      },
    },
  ];
}

/** Tab "1. Hàng tiền" theo ảnh MISA; thêm cột "Số phiếu nhập" để biết trả hàng của lô nào. */
export function goodsColumns(options: ReturnColumnOptions): Column[] {
  const { editable, isStockOut, settlement } = options;
  return [
    ...itemColumns(options),
    ...(isStockOut ? stockColumns(options) : []),
    text('debitAccount', settlement === 'cash' ? 'TK tiền' : 'TK công nợ', editable, 110),
    // [GIẢ ĐỊNH] Không qua kho chưa có ảnh cột: TK kho đổi thành TK chi phí.
    text('creditAccount', isStockOut ? 'TK kho' : 'TK chi phí', editable, 100),
    text('specCode', 'Mã quy cách', editable, 120),
    { field: 'unit', headerName: 'ĐVT', width: 80, editable: false },
    money('quantity', 'Số lượng', editable, 100),
    money('unitPrice', 'Đơn giá', editable),
    money('amount', 'Thành tiền'),
    text('vatDescription', 'Diễn giải thuế', editable, 230),
    money('vatRate', '% thuế GTGT', editable, 115),
    money('vatAmount', 'Tiền thuế GTGT', false, 140),
    text('vatAccount', 'TK thuế GTGT', editable),
    text('purchaseGroup', 'Nhóm HHDV mua vào', editable, 180),
    ...(isStockOut ? [text('lotNo', 'Số lô', false, 100), expiryDateColumn<ReturnLineRow>(false)] : []),
    text('purchaseVoucherNo', 'Số CT mua hàng', false, 150),
    text('purchaseInvoiceNo', 'Số HĐ mua hàng', false, 150),
    date('purchaseInvoiceDate', 'Ngày HĐ mua hàng'),
    text('purchaseOrderNo', 'Đơn mua hàng', editable),
    text('offsetDocNo', 'Số CT đối trừ', false),
    text('purchaseContract', 'Hợp đồng mua', editable),
    text('loanNo', 'Số khế ước', editable),
    text('statCode', 'Mã thống kê', editable),
  ];
}

/** Tab "2. Thống kê", chỉ có khi không trả hàng trong kho. [GIẢ ĐỊNH] Cột sau "Hợp đồng mua" bị khuất trên ảnh. */
export function statisticColumns(options: ReturnColumnOptions): Column[] {
  const { editable } = options;
  return [
    ...itemColumns(options),
    text('expenseItem', 'Khoản mục CP', editable),
    text('department', 'Đơn vị', editable),
    text('costObject', 'Đối tượng THCP', editable, 160),
    text('project', 'Công trình', editable),
    text('salesOrder', 'Đơn đặt hàng', editable),
    text('purchaseContract', 'Hợp đồng mua', editable),
    text('salesContract', 'Hợp đồng bán', editable),
    text('loanNo', 'Số khế ước', editable),
    text('statCode', 'Mã thống kê', editable),
  ];
}

/** Lưới của cửa sổ "Hóa đơn trả lại hàng mua". */
export const invoiceColumns: Column[] = [
  { field: 'itemCode', headerName: 'Mã hàng', width: 150, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'itemName', headerName: 'Tên hàng', width: 240 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  money('quantity', 'Số lượng', false, 100),
  money('unitPriceAfterTax', 'Đơn giá sau thuế', false, 140),
  money('unitPrice', 'Đơn giá'),
  money('amount', 'Thành tiền'),
  money('vatRate', '% thuế GTGT', false, 115),
  money('vatAmount', 'Tiền thuế GTGT', false, 140),
];

export function returnTotalRow(lines: PurchaseReturnLine[]): ReturnLineRow[] {
  const totals = computeReturnTotals(lines);
  return [
    {
      ...createEmptyReturnLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      vatAccount: '',
      // Cột không cộng tổng để trống, không hiện số 0.
      unitPrice: null as unknown as number,
      unitPriceAfterTax: null as unknown as number,
      vatRate: null as unknown as number,
      quantity: totals.quantity,
      amount: totals.goodsAmount,
      vatAmount: totals.vatAmount,
    },
  ];
}
