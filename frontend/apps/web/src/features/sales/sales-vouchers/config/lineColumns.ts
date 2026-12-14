import { createElement } from 'react';
import type { ColDef, ICellRendererParams, ValueFormatterParams } from 'ag-grid-community';
import {
  computeSalesTotals,
  createEmptySalesLine,
  isExportSale,
  type ItemRow,
  type SalesType,
  type SalesVoucherLine,
} from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type SalesLineRow = SalesVoucherLine & { totalLabel?: string };

type Column = ColDef<SalesLineRow>;
type Field = keyof SalesVoucherLine;

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const money = (field: Field, headerName: string, editable = false, width = 120): Column => ({
  field,
  headerName,
  width,
  editable,
  type: 'rightAligned',
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: number,
});
const text = (field: Field, headerName: string, editable: boolean, width = 130): Column => ({
  field,
  headerName,
  width,
  editable,
});
/** Ô tích; dòng tổng để trống. */
const check = (field: Field, headerName: string, editable: boolean, width: number): Column => ({
  field,
  headerName,
  width,
  editable,
  cellDataType: 'boolean',
  cellRendererSelector: (p) =>
    p.node.rowPinned ? { component: () => null } : { component: 'agCheckboxCellRenderer' },
  cellStyle: { display: 'flex', justifyContent: 'center' },
});

export interface SalesColumnOptions {
  type: SalesType;
  editable: boolean;
  /** "Kiêm phiếu xuất kho": có chọn lô. */
  issueStock: boolean;
  /** Vật tư chọn được ở ô "Mã hàng". */
  items?: ItemRow[];
  onAddItem?: (lineId: string) => void;
  warehouseCodes?: string[];
  onPickLot?: (lineId: string) => void;
}

function itemColumns({ editable, items = [], onAddItem }: SalesColumnOptions): Column[] {
  return [
    {
      field: 'itemCode',
      headerName: 'Mã hàng',
      width: 150,
      pinned: 'left',
      editable,
      ...itemLookup(items, onAddItem, { showPrices: true }),
      valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string),
    },
    { field: 'itemName', headerName: 'Tên hàng', width: 200, pinned: 'left', editable: false },
  ];
}

const warehouseColumn = ({ editable, warehouseCodes = [] }: SalesColumnOptions): Column => ({
  field: 'warehouseCode',
  headerName: 'Kho',
  width: 100,
  editable,
  cellEditor: 'agSelectCellEditor',
  cellEditorParams: { values: warehouseCodes },
});

/** Phiếu nhập đã chọn; bấm để mở "Chọn chứng từ nhập". */
function lotColumn({ editable, onPickLot }: SalesColumnOptions): Column {
  return {
    field: 'receiptNo',
    headerName: 'Số phiếu nhập',
    width: 160,
    editable: false,
    cellRenderer: (p: ICellRendererParams<SalesLineRow>) => {
      const line = p.data;
      if (!line || p.node.rowPinned) return null;
      if (!editable || !line.itemCode || line.waiting) return line.receiptNo;
      return createElement(
        'button',
        { type: 'button', className: 'grid-pick-lot', onClick: () => onPickLot?.(line.id) },
        line.receiptNo || 'Chọn phiếu nhập...',
      );
    },
  };
}

const unitColumn: Column = { field: 'unit', headerName: 'ĐVT', width: 80, editable: false };

/**
 * Tab "1. Hàng tiền", theo ảnh MISA từng loại. Thêm cột chọn phiếu nhập và "Chờ hàng về" để thao tác ngay.
 */
export function goodsColumns(options: SalesColumnOptions): Column[] {
  const { type, editable, issueStock } = options;
  const domestic = type === 1;
  const debitHeader = type === 3 || type === 4 ? 'TK Nợ' : 'TK công nợ/chi phí';
  const creditHeader = type === 3 || type === 4 ? 'TK Có' : 'TK doanh thu';
  const accounts = [
    text('debitAccount', debitHeader, editable, 150),
    text('revenueAccount', creditHeader, editable, 120),
  ];
  const stock = [
    warehouseColumn(options),
    ...(issueStock ? [lotColumn(options), check('waiting', 'Chờ hàng về', editable, 115)] : []),
  ];
  const specCode = text('specCode', 'Mã quy cách', editable, 120);
  const quantity = money('quantity', 'Số lượng', editable, 100);
  const prices = [
    money('unitPrice', 'Đơn giá', editable),
    money('amount', 'Thành tiền'),
    money('discountRate', 'Tỷ lệ CK (%)', editable, 110),
    money('discountAmount', 'Tiền chiết khấu', false, 130),
  ];
  const tail = [
    text('salesOrder', 'Đơn đặt hàng', editable),
    text('loanNo', 'Số khế ước', editable),
  ];

  if (domestic) {
    return [
      ...itemColumns(options),
      ...stock,
      check('isPromotion', 'Hàng KM', editable, 95),
      unitColumn,
      quantity,
      ...prices,
      money('vatRate', '% thuế GTGT', editable, 115),
      money('vatAmount', 'Tiền thuế GTGT', false, 130),
      ...accounts,
      text('discountAccount', 'TK chiết khấu', editable, 120),
      specCode,
    ];
  }
  return [
    ...itemColumns(options),
    ...stock,
    ...accounts,
    specCode,
    unitColumn,
    quantity,
    money('unitPriceAfterTax', 'Đơn giá sau thuế', false, 140),
    ...prices,
    text('discountAccount', 'TK chiết khấu', editable, 120),
    ...tail,
  ];
}

/** Tab "2. Thuế": loại 2, 4 là thuế xuất khẩu; loại 3 chỉ có thuế GTGT. */
export function taxColumns(options: SalesColumnOptions): Column[] {
  const { type, editable } = options;
  const vatRate = money('vatRate', '% thuế GTGT', editable, 115);
  const vatAmount = money('vatAmount', 'Tiền thuế GTGT', false, 140);
  if (isExportSale(type)) {
    return [
      ...itemColumns(options),
      money('exportTaxBase', 'Giá tính thuế XK', false, 150),
      money('exportTaxRate', '% thuế xuất khẩu', editable, 140),
      money('exportTaxAmount', 'Tiền thuế xuất khẩu', false, 160),
      text('exportTaxAccount', 'TK thuế xuất khẩu', editable, 150),
      vatRate,
    ];
  }
  if (type === 3) return [...itemColumns(options), vatRate, vatAmount];
  return [
    ...itemColumns(options),
    text('vatDescription', 'Diễn giải thuế', editable, 240),
    vatRate,
    vatAmount,
    text('vatAccount', 'TK thuế GTGT', editable),
    text('vatOffsetDocNo', 'Số CT đối trừ', editable),
  ];
}

/** Tab "3. Giá vốn": lấy theo phiếu nhập đã chọn, không sửa tay. */
export function costColumns(options: SalesColumnOptions): Column[] {
  const { type, editable } = options;
  const domestic = type === 1;
  const main = (colId: string, headerName: string, get: (line: SalesLineRow) => unknown, numeric = false): Column => ({
    colId,
    headerName,
    width: 150,
    editable: false,
    valueGetter: (p) => (p.data && !p.node?.rowPinned && p.data.itemCode ? get(p.data) : ''),
    ...(numeric ? { type: 'rightAligned', valueFormatter: (p) => (p.value === '' ? '' : fmtNumber(p.value as number)) } : {}),
  });
  return [
    ...itemColumns(options),
    warehouseColumn(options),
    text('costAccount', 'TK giá vốn', editable, 110),
    text('inventoryAccount', 'TK kho', editable, 100),
    unitColumn,
    money('quantity', 'Số lượng', editable, 100),
    ...(options.issueStock ? [lotColumn(options)] : []),
    money('unitCost', 'Đơn giá vốn', false, 130),
    // Đơn vị chuyển đổi chỉ có trên lưới loại 1.
    ...(domestic
      ? [
          main('mainUnit', 'Đơn vị chính (ĐVC)', (l) => l.unit),
          main('rate', 'Tỷ lệ chuyển đổi', () => 1, true),
          main('operator', 'Phép tính', () => '*'),
          main('mainQuantity', 'Số lượng theo ĐVC', (l) => l.quantity, true),
          main('mainCost', 'Đơn giá vốn theo ĐVC', (l) => l.unitCost, true),
        ]
      : []),
    money('costAmount', 'Tiền vốn', false, 130),
    { field: 'lotNo', headerName: 'Số lô', width: 110, editable: false },
    {
      field: 'expiryDate',
      headerName: 'Hạn sử dụng',
      width: 130,
      editable: false,
      valueFormatter: (p) => fmtDate(p.value as string | null),
    },
    ...(domestic ? [text('costOffsetDocNo', 'Số CT đối trừ', editable)] : []),
  ];
}

/** Tab "4. Thống kê". Chưa có danh mục cho các ô này nên gõ tự do. */
export function statisticColumns(options: SalesColumnOptions): Column[] {
  const { type, editable } = options;
  const domestic = type === 1;
  return [
    ...itemColumns(options),
    text('department', 'Đơn vị', editable),
    text('project', 'Công trình', editable),
    text('salesOrder', 'Đơn đặt hàng', editable),
    text('salesContract', 'Hợp đồng bán', editable),
    text('costObject', 'Đối tượng THCP', editable, 150),
    ...(domestic ? [] : [text('loanNo', 'Số khế ước', editable)]),
    text('statCode', 'Mã thống kê', editable),
    ...(domestic ? [text('statOffsetDocNo', 'Số CT đối trừ', editable)] : []),
  ];
}

export function salesTotalRow(lines: SalesVoucherLine[]): SalesLineRow[] {
  const totals = computeSalesTotals(lines);
  return [
    {
      ...createEmptySalesLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      debitAccount: '',
      vatAccount: '',
      costAccount: '',
      quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
      amount: totals.goodsAmount,
      discountAmount: totals.discountAmount,
      vatAmount: totals.vatAmount,
      costAmount: totals.costAmount,
      exportTaxBase: lines.reduce((sum, l) => sum + l.exportTaxBase, 0),
      exportTaxAmount: lines.reduce((sum, l) => sum + l.exportTaxAmount, 0),
      exportTaxAccount: '',
      // Đơn giá và tỷ lệ không cộng được nên để trống.
      ...({ unitPrice: null, unitPriceAfterTax: null, unitCost: null, vatRate: null, exportTaxRate: null, discountRate: null } as unknown as Partial<SalesVoucherLine>),
    },
  ];
}
