import type { ColDef, ColGroupDef, ValueFormatterParams } from 'ag-grid-community';
import { stockCountAction, type ItemRow, type StockCountLine } from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type CountLineRow = StockCountLine & { totalLabel?: string };

const number = (p: ValueFormatterParams) => fmtNumber(p.value as number | null);

const quantity = (editable: boolean): ColDef<CountLineRow> => ({
  type: 'rightAligned',
  width: 125,
  editable: (p) => editable && !p.node.rowPinned,
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: number,
});

export const difference = (line: StockCountLine) => line.countedQuantity - line.bookQuantity;

/** Cột bảng kiểm kê theo ảnh MISA: nhóm "Số lượng" và "Phẩm chất". */
export function buildCountColumns({
  editable,
  items = [],
  onAddItem,
  warehouseCodes = [],
  warehouseName,
}: {
  editable: boolean;
  items?: ItemRow[];
  onAddItem?: (lineId: string) => void;
  warehouseCodes?: string[];
  /** Có thì thêm cột "Tên kho" (khung chi tiết ở danh sách). */
  warehouseName?: (code: string) => string;
}): (ColDef<CountLineRow> | ColGroupDef<CountLineRow>)[] {
  const pick = (values: string[]): ColDef<CountLineRow> => ({
    editable,
    cellEditor: 'agSelectCellEditor',
    cellEditorParams: { values },
  });
  const warehouseColumns: ColDef<CountLineRow>[] = [
    { field: 'warehouseCode', headerName: 'Mã kho', width: 100, ...pick(warehouseCodes) },
  ];
  if (warehouseName) {
    warehouseColumns.push({
      colId: 'warehouseName',
      headerName: 'Tên kho',
      width: 150,
      valueGetter: (p) => (p.data?.warehouseCode ? warehouseName(p.data.warehouseCode) : ''),
    });
  }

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
    ...warehouseColumns,
    { field: 'unit', headerName: 'ĐVT', width: 80, editable: false },
    {
      headerName: 'Số lượng',
      children: [
        { field: 'bookQuantity', headerName: 'Theo sổ kế toán', ...quantity(false) },
        { field: 'countedQuantity', headerName: 'Theo kiểm kê', ...quantity(editable) },
        {
          colId: 'difference',
          headerName: 'Chênh lệch',
          ...quantity(false),
          valueGetter: (p) => (p.data ? difference(p.data) : null),
          cellClass: (p) => ((p.value as number) < 0 ? 'stock-danger' : (p.value as number) > 0 ? 'stock-warn' : ''),
        },
      ],
    },
    {
      headerName: 'Phẩm chất',
      children: [
        { field: 'goodQuantity', headerName: 'Còn tốt 100%', ...quantity(false) },
        { field: 'poorQuantity', headerName: 'Kém phẩm chất', ...quantity(editable) },
        { field: 'lostQuantity', headerName: 'Mất phẩm chất', ...quantity(editable) },
      ],
    },
    {
      colId: 'action',
      headerName: 'Xử lý',
      width: 110,
      editable: false,
      valueGetter: (p) => (p.data && !p.node?.rowPinned ? stockCountAction(p.data) : ''),
    },
  ];
}

export function countTotalRow(lines: StockCountLine[]): CountLineRow[] {
  const sum = (of: (l: StockCountLine) => number) => lines.reduce((total, l) => total + of(l), 0);
  return [
    {
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      itemCode: '',
      itemName: '',
      warehouseCode: '',
      unit: '',
      bookQuantity: sum((l) => l.bookQuantity),
      countedQuantity: sum((l) => l.countedQuantity),
      goodQuantity: sum((l) => l.goodQuantity),
      poorQuantity: sum((l) => l.poorQuantity),
      lostQuantity: sum((l) => l.lostQuantity),
    },
  ];
}
