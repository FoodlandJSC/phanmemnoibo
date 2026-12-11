import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import {
  computeSalesReturnTotals,
  createEmptySalesReturnLine,
  type ItemRow,
  type ReturnPriceMode,
  type ReturnSettlement,
  type SalesReturnLine,
  type SalesReturnType,
  type SoldIssue,
} from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { expiryDateColumn } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type SalesReturnLineRow = SalesReturnLine & { totalLabel?: string };
type Column = ColDef<SalesReturnLineRow>;
type Field = keyof SalesReturnLine;

export interface SalesReturnColumnOptions {
  type: SalesReturnType;
  settlement: ReturnSettlement;
  priceMode: ReturnPriceMode;
  editable: boolean;
  items?: ItemRow[];
  onAddItem?: (lineId: string) => void;
  warehouseCodes?: string[];
  /** Các lần xuất bán của khách đang chọn, để chọn "Số phiếu xuất". */
  issues?: SoldIssue[];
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
const locked = (field: Field, headerName: string, width = 130): Column => ({ field, headerName, width, editable: false });

/**
 * MISA có hai bố cục "Hàng tiền": loại 1 giảm trừ công nợ (có % thuế, hạn sử dụng) và các trường hợp còn lại
 * (có mã quy cách, đơn giá sau thuế, thuế nằm ở tab Thuế).
 */
export const isDetailedLayout = (type: SalesReturnType, settlement: ReturnSettlement) =>
  type === 1 && settlement === 'offsetDebt';

function itemColumns({ editable, items = [], onAddItem }: SalesReturnColumnOptions): Column[] {
  return [
    {
      field: 'itemCode',
      headerName: 'Mã hàng',
      width: 150,
      pinned: 'left',
      // Dòng đã lấy từ chứng từ bán gốc thì giữ nguyên mặt hàng.
      editable: (p) => editable && !p.data?.salesVoucherLineId,
      ...itemLookup(items, onAddItem, { showPrices: true }),
      valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string),
    },
    { field: 'itemName', headerName: 'Tên hàng', width: 210, pinned: 'left', editable: false },
  ];
}

/** Cột cuối mọi tab: phiếu xuất của lần bán, chọn để lấy giá vốn, kho, hạn dùng. */
function issueColumn({ editable, issues = [] }: SalesReturnColumnOptions): Column {
  return {
    field: 'issueNo',
    headerName: 'Số phiếu xuất',
    width: 150,
    editable,
    cellEditor: 'agSelectCellEditor',
    cellEditorParams: (p: { data: SalesReturnLine }) => ({
      values: ['', ...new Set(issues.filter((x) => x.itemCode === p.data.itemCode).map((x) => x.docNo))],
    }),
  };
}

/** Tab "1. Hàng tiền". */
export function goodsColumns(options: SalesReturnColumnOptions): Column[] {
  const { type, settlement, editable } = options;
  const cash = settlement === 'cash';
  const accounts = [
    text('returnAccount', 'TK trả lại', editable, 100),
    text('settleAccount', cash ? 'TK tiền' : 'TK công nợ', editable, 100),
  ];
  const discount = [
    money('discountRate', 'Tỷ lệ CK (%)', editable, 115),
    money('discountAmount', 'Tiền chiết khấu', false, 140),
  ];
  if (isDetailedLayout(type, settlement)) {
    return [
      ...itemColumns(options),
      ...accounts,
      { field: 'unit', headerName: 'ĐVT', width: 80, editable: false },
      money('quantity', 'Số lượng', editable, 100),
      money('unitPrice', 'Đơn giá', editable),
      money('amount', 'Thành tiền'),
      ...discount,
      money('vatRate', '% thuế GTGT', editable, 115),
      text('discountAccount', 'TK chiết khấu', editable, 115),
      locked('salesVoucherNo', 'Số CT bán hàng', 140),
      expiryDateColumn<SalesReturnLineRow>(false),
      text('salesOrderNo', 'Đơn đặt hàng', editable),
      text('loanNo', 'Số khế ước', editable),
      issueColumn(options),
    ];
  }
  return [
    ...itemColumns(options),
    ...accounts,
    text('specCode', 'Mã quy cách', editable, 120),
    { field: 'unit', headerName: 'ĐVT', width: 80, editable: false },
    money('quantity', 'Số lượng', editable, 100),
    money('unitPriceAfterTax', 'Đơn giá sau thuế', false, 140),
    money('unitPrice', 'Đơn giá', editable),
    money('amount', 'Thành tiền'),
    ...discount,
    text('discountAccount', 'TK chiết khấu', editable, 115),
    locked('salesVoucherNo', 'Số CT bán hàng', 140),
    text('salesOrderNo', 'Đơn đặt hàng', editable),
    ...(cash ? [text('incomeExpenseItem', 'Mục thu/chi', editable, 140)] : []),
    text('loanNo', 'Số khế ước', editable),
    issueColumn(options),
  ];
}

/** Tab "2. Thuế" (ủy thác xuất khẩu không có thuế GTGT). */
export function taxColumns(options: SalesReturnColumnOptions): Column[] {
  const { type, settlement, editable } = options;
  if (isDetailedLayout(type, settlement)) {
    return [
      ...itemColumns(options),
      text('vatDescription', 'Diễn giải thuế', editable, 230),
      money('vatRate', '% thuế GTGT', editable, 115),
      money('vatAmount', 'Tiền thuế GTGT', false, 140),
      text('vatAccount', 'TK thuế GTGT', editable),
      text('purchaseGroup', 'Nhóm HHDV mua vào', editable, 180),
      issueColumn(options),
    ];
  }
  return [
    ...itemColumns(options),
    money('vatRate', '% thuế GTGT', editable, 115),
    money('vatAmount', 'Tiền thuế GTGT', false, 140),
    issueColumn(options),
  ];
}

/** Tab "Giá vốn": hàng nhập lại kho. Đơn giá vốn chỉ sửa tay khi chọn "Nhập đơn giá bằng tay". */
export function costColumns(options: SalesReturnColumnOptions): Column[] {
  const { editable, priceMode, warehouseCodes = [] } = options;
  return [
    ...itemColumns(options),
    {
      field: 'warehouseCode',
      headerName: 'Kho',
      width: 100,
      editable,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: warehouseCodes },
    },
    text('inventoryAccount', 'TK kho', editable, 100),
    text('costAccount', 'TK giá vốn', editable, 100),
    { field: 'unit', headerName: 'ĐVT', width: 80, editable: false },
    money('quantity', 'Số lượng', editable, 100),
    money('unitCost', 'Đơn giá vốn', editable && priceMode === 'manual'),
    money('costAmount', 'Tiền vốn'),
    text('lotNo', 'Số lô', editable, 110),
    expiryDateColumn<SalesReturnLineRow>(editable),
    text('productionOrderNo', 'Lệnh sản xuất', editable),
    issueColumn(options),
  ];
}

/** Tab "Thống kê". */
export function statisticColumns(options: SalesReturnColumnOptions): Column[] {
  const { editable } = options;
  return [
    ...itemColumns(options),
    text('department', 'Đơn vị', editable),
    text('costObject', 'Đối tượng THCP', editable, 160),
    text('project', 'Công trình', editable),
    text('salesOrderNo', 'Đơn đặt hàng', editable),
    text('salesContract', 'Hợp đồng bán', editable),
    text('loanNo', 'Số khế ước', editable),
    text('statCode', 'Mã thống kê', editable),
    issueColumn(options),
  ];
}

export function salesReturnTotalRow(lines: SalesReturnLine[]): SalesReturnLineRow[] {
  const totals = computeSalesReturnTotals(lines);
  const blank = null as unknown as number;
  return [
    {
      ...createEmptySalesReturnLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      returnAccount: '',
      settleAccount: '',
      discountAccount: '',
      vatAccount: '',
      costAccount: '',
      quantity: totals.quantity,
      unitPrice: blank,
      unitPriceAfterTax: blank,
      amount: totals.goodsAmount,
      discountRate: blank,
      discountAmount: totals.discountAmount,
      vatRate: blank,
      vatAmount: totals.vatAmount,
      unitCost: blank,
      costAmount: totals.costAmount,
    },
  ];
}
