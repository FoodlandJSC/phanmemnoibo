import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import {
  computeVoucherTotals,
  createEmptyVoucherLine,
  type ItemRow,
  type PurchaseVoucherLine,
  type PurchaseVoucherType,
} from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { expiryDateColumn } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type VoucherLineRow = PurchaseVoucherLine & { totalLabel?: string };

type Column = ColDef<VoucherLineRow>;

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const money = (field: keyof PurchaseVoucherLine, headerName: string, editable = false, width = 120): Column => ({
  field,
  headerName,
  width,
  editable,
  type: 'rightAligned',
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: number,
});
const text = (field: keyof PurchaseVoucherLine, headerName: string, width = 130): Column => ({ field, headerName, width });
const readOnlyText = (field: keyof PurchaseVoucherLine, headerName: string, width: number): Column => ({
  field,
  headerName,
  width,
  editable: false,
});

interface Options {
  type: PurchaseVoucherType;
  editable: boolean;
  items?: ItemRow[];
  onAddItem?: (lineId: string) => void;
  warehouseCodes?: string[];
}

function itemColumns({ editable, items = [], onAddItem }: Options): Column[] {
  return [
    {
      field: 'itemCode',
      headerName: 'Mã hàng',
      width: 120,
      pinned: 'left',
      editable,
      ...itemLookup(items, onAddItem),
      valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string),
    },
    { field: 'itemName', headerName: 'Tên hàng', width: 160, pinned: 'left', editable: false },
  ];
}

/**
 * Tab "1. Hàng tiền". Cột theo ảnh MISA nhưng xếp lại để đọc từ trái sang phải là ra tổng:
 * Số lượng × Đơn giá = Thành tiền − Chiết khấu + Thuế + Phí vận chuyển = Giá trị nhập kho.
 * Thông tin kho, lô và tài khoản để phía sau.
 * [GIẢ ĐỊNH] Loại 2 (không qua kho) chưa có ảnh lưới: bỏ Kho, Giá trị nhập kho, Số lô, Hạn sử dụng.
 */
export function goodsColumns(options: Options): Column[] {
  const { type, editable, warehouseCodes = [] } = options;
  const stock = type === 'stock';
  const only = (columns: Column[]) => (stock ? columns : []);
  return [
    ...itemColumns(options),
    readOnlyText('unit', 'ĐVT', 60),
    money('quantity', 'Số lượng', editable, 85),
    money('unitPrice', 'Đơn giá', editable, 85),
    money('amount', 'Thành tiền', false, 110),
    money('discountRate', '% CK', editable, 65),
    money('discountAmount', 'Chiết khấu', false, 90),
    money('vatRate', '% thuế', editable, 70),
    money('vatAmount', 'Tiền thuế', false, 100),
    // Phí nhập một lần cho cả chứng từ, đây là phần tự chia cho dòng.
    { ...money('shippingAmount', 'Phí VC được chia', false, 135), headerTooltip: 'Phần phí vận chuyển của cả đơn chia cho dòng này theo tiền hàng.' },
    ...only([money('stockValue', 'Giá trị nhập kho', false, 135)]),
    {
      colId: 'unitStockCost',
      headerName: 'Giá nhập',
      headerTooltip: 'Một đơn vị: giá gốc sau chiết khấu + thuế + phí vận chuyển.',
      width: 110,
      editable: false,
      type: 'rightAligned',
      valueGetter: (p) =>
        p.node?.rowPinned || !p.data?.quantity ? null : Math.round(p.data.stockValue / p.data.quantity),
      valueFormatter: number,
    },
    money('unitPriceAfterTax', 'Đơn giá sau thuế', false, 140),
    ...only([
      {
        field: 'warehouseCode',
        headerName: 'Kho',
        width: 100,
        editable,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: warehouseCodes },
      },
      text('lotNo', 'Số lô', 110),
      expiryDateColumn<VoucherLineRow>(options.editable),
    ]),
    readOnlyText('purchaseOrderNo', 'Đơn mua hàng', 140),
    text('debitAccount', stock ? 'TK kho' : 'TK chi phí', 100),
    text('creditAccount', 'TK công nợ', 110),
  ];
}

/** Tab "2. Thuế". */
export function taxColumns(options: Options): Column[] {
  return [
    ...itemColumns(options),
    text('vatDescription', 'Diễn giải thuế', 240),
    money('vatRate', '% thuế GTGT', options.editable, 115),
    money('vatAmount', 'Tiền thuế GTGT', false, 140),
    money('reducedVatAmount', 'Thuế GTGT được giảm', options.editable, 170),
    text('vatAccount', 'TK thuế GTGT'),
    text('purchaseGroup', 'Nhóm HHDV mua vào', 200),
  ];
}

/** Tab "3. Thống kê". Chưa có danh mục cho các ô này nên gõ tự do. */
export function statisticColumns(options: Options): Column[] {
  return [
    ...itemColumns(options),
    text('expenseItem', 'Khoản mục CP'),
    text('department', 'Đơn vị'),
    text('costObject', 'Đối tượng THCP', 150),
    text('project', 'Công trình'),
    text('salesOrder', 'Đơn đặt hàng'),
    text('purchaseContract', 'Hợp đồng mua'),
    text('salesContract', 'Hợp đồng bán'),
    text('loanNo', 'Số khế ước'),
    text('statCode', 'Mã thống kê'),
  ];
}

export function voucherTotalRow(lines: PurchaseVoucherLine[]): VoucherLineRow[] {
  const totals = computeVoucherTotals(lines);
  return [
    {
      ...createEmptyVoucherLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      vatAccount: '',
      // Đơn giá và tỷ lệ không cộng được: để trống thay vì hiện 0.
      unitPrice: null as unknown as number,
      unitPriceAfterTax: null as unknown as number,
      discountRate: null as unknown as number,
      vatRate: null as unknown as number,
      quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
      amount: totals.goodsAmount,
      discountAmount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      shippingAmount: totals.shippingAmount,
      stockValue: totals.stockValue,
      reducedVatAmount: lines.reduce((sum, l) => sum + l.reducedVatAmount, 0),
    },
  ];
}
