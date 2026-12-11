import { createElement } from 'react';
import type { ColDef, ICellRendererParams, ValueFormatterParams } from 'ag-grid-community';
import { createEmptyTransferLine, type ItemRow, type StockTransferLine } from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type TransferLineRow = StockTransferLine & { totalLabel?: string };

type Column = ColDef<TransferLineRow>;

interface Options {
  editable: boolean;
  items: ItemRow[];
  onAddItem?: (lineId: string) => void;
  warehouseCodes: string[];
  /** Mở hộp "Chọn chứng từ nhập" cho dòng. */
  onPickLot: (lineId: string) => void;
}

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const text = (field: keyof StockTransferLine, headerName: string, editable: boolean, width = 130): Column => ({ field, headerName, width, editable });
const locked = (field: keyof StockTransferLine, headerName: string, width = 130): Column => ({ field, headerName, width, editable: false });

/** Cột theo ảnh MISA "Xuất chuyển kho nội bộ", thêm "Số phiếu nhập" để chọn lô chuyển đi. */
export function transferColumns({ editable, items, onAddItem, warehouseCodes, onPickLot }: Options): Column[] {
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
    { ...locked('fromWarehouse', 'Xuất tại kho', 120) },
    {
      field: 'receiptNo',
      headerName: 'Số phiếu nhập',
      width: 160,
      editable: false,
      cellRenderer: (p: ICellRendererParams<TransferLineRow>) => {
        const line = p.data;
        if (!line || p.node.rowPinned) return null;
        if (!editable || !line.itemCode) return line.receiptNo;
        return createElement('button', { type: 'button', className: 'grid-pick-lot', onClick: () => onPickLot(line.id) }, line.receiptNo || 'Chọn phiếu nhập...');
      },
    },
    {
      field: 'toWarehouse',
      headerName: 'Nhập tại kho',
      width: 120,
      editable,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: (p: { data: TransferLineRow }) => ({ values: ['', ...warehouseCodes.filter((code) => code !== p.data.fromWarehouse)] }),
    },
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
    { field: 'unitPrice', headerName: 'Đơn giá', headerTooltip: 'Giá vốn của phiếu nhập đã chọn, giữ nguyên khi chuyển.', width: 120, editable: false, type: 'rightAligned', valueFormatter: number },
    { field: 'amount', headerName: 'Thành tiền', width: 120, editable: false, type: 'rightAligned', valueFormatter: number },
    locked('lotNo', 'Số lô', 110),
    { field: 'expiryDate', headerName: 'Hạn sử dụng', width: 130, editable: false, valueFormatter: (p) => fmtDate(p.value as string | null) },
    text('statCode', 'Mã thống kê', editable),
    text('offsetNo', 'Số CT đối trừ', editable),
  ];
}

export function transferTotalRow(lines: StockTransferLine[]): TransferLineRow[] {
  return [
    {
      ...createEmptyTransferLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
      amount: lines.reduce((sum, l) => sum + l.amount, 0),
    },
  ];
}
