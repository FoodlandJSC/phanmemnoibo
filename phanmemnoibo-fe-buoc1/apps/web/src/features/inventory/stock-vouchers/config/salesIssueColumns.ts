import { createElement } from 'react';
import type { ColDef, ICellRendererParams, ValueFormatterParams } from 'ag-grid-community';
import { createEmptySalesLine, type SalesVoucherLine } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type SalesIssueRow = SalesVoucherLine & { totalLabel?: string };

type Column = ColDef<SalesIssueRow>;
type Field = keyof SalesVoucherLine;

interface Options {
  editable: boolean;
  warehouseCodes: string[];
  /** Mở hộp "Chọn chứng từ nhập" cho dòng. */
  onPickLot: (lineId: string) => void;
}

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);
const text = (field: Field, headerName: string, editable: boolean, width = 130): Column => ({ field, headerName, width, editable });
const locked = (field: Field, headerName: string, width = 130): Column => ({ field, headerName, width, editable: false });

/** Hàng lấy từ chứng từ bán nên mã hàng, tên hàng, số lượng không sửa ở đây. */
const itemColumns: Column[] = [
  {
    field: 'itemCode',
    headerName: 'Mã hàng',
    width: 150,
    pinned: 'left',
    editable: false,
    valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string),
  },
  { field: 'itemName', headerName: 'Tên hàng', width: 220, pinned: 'left', editable: false },
];

/** Tab "1. Hàng tiền" của phiếu xuất loại Bán hàng (ảnh MISA). Đơn giá, thành tiền là giá vốn của phiếu nhập đã chọn. */
export function salesIssueGoodsColumns({ editable, warehouseCodes, onPickLot }: Options): Column[] {
  return [
    ...itemColumns,
    {
      field: 'warehouseCode',
      headerName: 'Kho',
      width: 100,
      editable,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: warehouseCodes },
    },
    {
      field: 'receiptNo',
      headerName: 'Số phiếu nhập',
      width: 160,
      editable: false,
      cellRenderer: (p: ICellRendererParams<SalesIssueRow>) => {
        const line = p.data;
        if (!line || p.node.rowPinned) return null;
        if (line.waiting) return 'Chờ hàng về';
        if (!editable || !line.itemCode) return line.receiptNo;
        return createElement('button', { type: 'button', className: 'grid-pick-lot', onClick: () => onPickLot(line.id) }, line.receiptNo || 'Chọn phiếu nhập...');
      },
    },
    text('costAccount', 'TK Nợ', editable, 90),
    text('inventoryAccount', 'TK Có', editable, 90),
    locked('unit', 'ĐVT', 80),
    { field: 'quantity', headerName: 'Số lượng', width: 100, editable: false, type: 'rightAligned', valueFormatter: number },
    { field: 'unitCost', headerName: 'Đơn giá', headerTooltip: 'Giá vốn của phiếu nhập đã chọn.', width: 120, editable: false, type: 'rightAligned', valueFormatter: number },
    { field: 'costAmount', headerName: 'Thành tiền', width: 120, editable: false, type: 'rightAligned', valueFormatter: number },
    locked('lotNo', 'Số lô', 110),
    { field: 'expiryDate', headerName: 'Hạn sử dụng', width: 130, editable: false, valueFormatter: (p) => fmtDate(p.value as string | null) },
    text('costOffsetDocNo', 'Số CT đối trừ', editable),
    locked('salesOrder', 'Đơn đặt hàng'),
    text('loanNo', 'Số khế ước', editable),
  ];
}

/** Tab "2. Thống kê". Cột "Khoản mục CP" của MISA chưa có danh mục nên chưa làm. */
export function salesIssueStatisticColumns({ editable }: Options): Column[] {
  return [
    ...itemColumns,
    text('department', 'Đơn vị', editable),
    locked('salesOrder', 'Đơn đặt hàng'),
    text('salesContract', 'Hợp đồng bán', editable),
    text('loanNo', 'Số khế ước', editable),
    text('statCode', 'Mã thống kê', editable),
    text('statOffsetDocNo', 'Số CT đối trừ', editable),
  ];
}

export function salesIssueTotalRow(lines: SalesVoucherLine[]): SalesIssueRow[] {
  return [
    {
      ...createEmptySalesLine(),
      id: '__total__',
      costAccount: '',
      inventoryAccount: '',
      debitAccount: '',
      totalLabel: `Số dòng = ${lines.length}`,
      quantity: lines.reduce((sum, l) => sum + l.quantity, 0),
      costAmount: lines.reduce((sum, l) => sum + l.costAmount, 0),
    },
  ];
}
