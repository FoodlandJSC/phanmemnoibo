import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import {
  createEmptyReceiptLine,
  type ItemRow,
  type ReturnableIssue,
  type StockReceiptLine,
  type StockReceiptType,
} from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { expiryDateColumn } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type ReceiptLineRow = StockReceiptLine & { totalLabel?: string };

type Column = ColDef<ReceiptLineRow>;

interface Options {
  type: StockReceiptType;
  editable: boolean;
  items: ItemRow[];
  onAddItem?: (lineId: string) => void;
  warehouseCodes: string[];
  /** Dòng xuất để chọn "Số phiếu xuất" (hàng bán bị trả lại). */
  issues: ReturnableIssue[];
}

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const money = (field: keyof StockReceiptLine, headerName: string, editable: boolean, width = 120): Column => ({
  field,
  headerName,
  width,
  editable,
  type: 'rightAligned',
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: number,
});
const text = (field: keyof StockReceiptLine, headerName: string, width = 130): Column => ({ field, headerName, width });
const locked = (field: keyof StockReceiptLine, headerName: string, width = 130): Column => ({
  field,
  headerName,
  width,
  editable: false,
});

function itemColumns({ editable, items, onAddItem }: Options): Column[] {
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
    { field: 'itemName', headerName: 'Tên hàng', width: 220, pinned: 'left', editable: false },
  ];
}

function issueColumn({ editable, issues }: Options): Column {
  return {
    field: 'issueNo',
    headerName: 'Số phiếu xuất',
    width: 150,
    editable,
    cellEditor: 'agSelectCellEditor',
    cellEditorParams: (p: { data: ReceiptLineRow }) => ({
      values: ['', ...new Set(issues.filter((x) => x.itemCode === p.data.itemCode).map((x) => x.docNo))],
    }),
  };
}

/** Tab "1. Hàng tiền": mỗi loại một bộ cột theo ảnh MISA. */
export function goodsColumns(options: Options): Column[] {
  const { type, editable, warehouseCodes } = options;
  const common: Column[] = [
    ...itemColumns(options),
    {
      field: 'warehouseCode',
      headerName: 'Kho',
      width: 100,
      editable,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: warehouseCodes },
    },
    text('debitAccount', 'TK Nợ', 90),
    text('creditAccount', 'TK Có', 90),
    locked('specCode', 'Mã quy cách'),
    locked('unit', 'ĐVT', 80),
    money('quantity', 'Số lượng', editable, 100),
    money('unitPrice', 'Đơn giá', editable),
    money('amount', 'Thành tiền', false),
  ];
  const lot = [text('lotNo', 'Số lô', 110), expiryDateColumn<ReceiptLineRow>(editable)];
  if (type === 'salesReturn') {
    return [...common, ...lot, issueColumn(options), text('salesOrder', 'Đơn đặt hàng'), text('loanNo', 'Số khế ước')];
  }
  return [
    ...common,
    text('productionOrderNo', 'Lệnh sản xuất'),
    ...(type === 'other' ? [locked('finishedProduct', 'Thành phẩm')] : []),
    ...lot,
    text('loanNo', 'Số khế ước'),
  ];
}

/** Tab "2. Thống kê". */
export function statisticColumns(options: Options): Column[] {
  const items = itemColumns(options);
  if (options.type === 'production') {
    return [...items, text('costObject', 'Đối tượng THCP', 160), text('loanNo', 'Số khế ước'), text('statCode', 'Mã thống kê')];
  }
  const tail = [text('salesOrder', 'Đơn đặt hàng'), text('salesContract', 'Hợp đồng bán'), text('loanNo', 'Số khế ước'), text('statCode', 'Mã thống kê')];
  if (options.type === 'salesReturn') {
    return [...items, text('department', 'Đơn vị'), text('project', 'Công trình'), ...tail, issueColumn(options)];
  }
  return [
    ...items,
    text('expenseItem', 'Khoản mục CP'),
    text('department', 'Đơn vị'),
    text('costObject', 'Đối tượng THCP', 160),
    text('project', 'Công trình'),
    ...tail,
  ];
}

export function receiptTotalRow(lines: StockReceiptLine[]): ReceiptLineRow[] {
  return [
    {
      ...createEmptyReceiptLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
      amount: lines.reduce((sum, l) => sum + l.amount, 0),
    },
  ];
}
