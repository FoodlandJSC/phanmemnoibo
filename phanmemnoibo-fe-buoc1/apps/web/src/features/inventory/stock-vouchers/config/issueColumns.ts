import { createElement } from 'react';
import type { ColDef, ICellRendererParams, ValueFormatterParams } from 'ag-grid-community';
import { createEmptyIssueLine, type ItemRow, type StockIssueLine } from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type IssueLineRow = StockIssueLine & { totalLabel?: string };

type Column = ColDef<IssueLineRow>;

interface Options {
  editable: boolean;
  items: ItemRow[];
  onAddItem?: (lineId: string) => void;
  /** Mở hộp "Chọn chứng từ nhập" cho dòng. */
  onPickLot: (lineId: string) => void;
}

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const text = (field: keyof StockIssueLine, headerName: string, editable: boolean, width = 130): Column => ({ field, headerName, width, editable });
const locked = (field: keyof StockIssueLine, headerName: string, width = 130): Column => ({ field, headerName, width, editable: false });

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

/** Kho, số lô, hạn dùng và đơn giá theo phiếu nhập đã chọn nên không sửa tay. */
function lotColumn({ editable, onPickLot }: Options): Column {
  return {
    field: 'receiptNo',
    headerName: 'Số phiếu nhập',
    width: 160,
    editable: false,
    cellRenderer: (p: ICellRendererParams<IssueLineRow>) => {
      const line = p.data;
      if (!line || p.node.rowPinned) return null;
      if (!editable || !line.itemCode) return line.receiptNo;
      return createElement('button', { type: 'button', className: 'grid-pick-lot', onClick: () => onPickLot(line.id) }, line.receiptNo || 'Chọn phiếu nhập...');
    },
  };
}

/** Tab "1. Hàng tiền" của phiếu xuất khác (ảnh MISA). */
export function issueGoodsColumns(options: Options): Column[] {
  const { editable } = options;
  return [
    ...itemColumns(options),
    locked('warehouseCode', 'Kho', 100),
    lotColumn(options),
    text('debitAccount', 'TK Nợ', editable, 90),
    text('creditAccount', 'TK Có', editable, 90),
    locked('specCode', 'Mã quy cách'),
    locked('unit', 'ĐVT', 80),
    {
      field: 'quantity',
      headerName: 'Số lượng',
      width: 100,
      editable,
      type: 'rightAligned',
      cellEditor: 'agNumberCellEditor',
      cellEditorParams: { min: 0 },
      valueFormatter: number,
    },
    { field: 'unitPrice', headerName: 'Đơn giá', headerTooltip: 'Giá vốn của phiếu nhập đã chọn.', width: 120, editable: false, type: 'rightAligned', valueFormatter: number },
    { field: 'amount', headerName: 'Thành tiền', width: 120, editable: false, type: 'rightAligned', valueFormatter: number },
    locked('lotNo', 'Số lô', 110),
    { field: 'expiryDate', headerName: 'Hạn sử dụng', width: 130, editable: false, valueFormatter: (p) => fmtDate(p.value as string | null) },
    text('offsetNo', 'Số CT đối trừ', editable),
    text('loanNo', 'Số khế ước', editable),
  ];
}

/** Tab "2. Thống kê". */
export function issueStatisticColumns(options: Options): Column[] {
  const { editable } = options;
  return [
    ...itemColumns(options),
    text('objectCode', 'Đối tượng', editable),
    text('objectName', 'Tên đối tượng', editable, 200),
    text('expenseItem', 'Khoản mục CP', editable),
    text('department', 'Đơn vị', editable),
    text('loanNo', 'Số khế ước', editable),
    text('statCode', 'Mã thống kê', editable),
    text('offsetNo', 'Số CT đối trừ', editable),
  ];
}

export function issueTotalRow(lines: StockIssueLine[]): IssueLineRow[] {
  return [
    {
      ...createEmptyIssueLine(),
      id: '__total__',
      debitAccount: '',
      totalLabel: `Số dòng = ${lines.length}`,
      quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
      amount: lines.reduce((sum, l) => sum + l.amount, 0),
    },
  ];
}
