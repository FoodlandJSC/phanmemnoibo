import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import {
  computeSalesOrderTotals,
  createEmptySalesOrderLine,
  type ItemRow,
  type SalesOrderLine,
} from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type SalesOrderLineRow = SalesOrderLine & { totalLabel?: string };
type Column = ColDef<SalesOrderLineRow>;
type Field = keyof SalesOrderLine;

export interface SalesOrderColumnOptions {
  editable: boolean;
  items?: ItemRow[];
  onAddItem?: (lineId: string) => void;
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

/** Cột "Hàng tiền" theo ảnh MISA. Cột "Số lượng đã giao" cuối bảng là thêm để xem tiến độ. */
export function salesOrderColumns({ editable, items = [], onAddItem }: SalesOrderColumnOptions): Column[] {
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
    { field: 'itemName', headerName: 'Tên hàng', width: 240, pinned: 'left', editable: false },
    {
      field: 'isPromotion',
      headerName: 'Hàng khuyến mại',
      width: 140,
      editable,
      cellDataType: 'boolean',
      cellRendererSelector: (p) =>
        p.node.rowPinned ? { component: () => null } : { component: 'agCheckboxCellRenderer' },
      cellStyle: { display: 'flex', justifyContent: 'center' },
    },
    { field: 'unit', headerName: 'ĐVT', width: 90, editable: false },
    money('quantity', 'Số lượng', editable, 110),
    money('unitPrice', 'Đơn giá', editable),
    money('vatRate', '% thuế GTGT', editable, 120),
    money('vatAmount', 'Tiền thuế GTGT', false, 150),
    money('discountRate', 'Tỷ lệ CK (%)', editable, 120),
    money('discountAmount', 'Tiền chiết khấu', false, 150),
    money('amount', 'Thành tiền'),
    money('deliveredQuantity', 'Số lượng đã giao', false, 150),
  ];
}

export function salesOrderTotalRow(lines: SalesOrderLine[]): SalesOrderLineRow[] {
  const totals = computeSalesOrderTotals(lines);
  const blank = null as unknown as number;
  return [
    {
      ...createEmptySalesOrderLine(),
      deliveredQuantity: lines.reduce((sum, l) => sum + l.deliveredQuantity, 0),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      quantity: totals.quantity,
      unitPrice: blank,
      vatRate: blank,
      vatAmount: totals.vatAmount,
      discountRate: blank,
      discountAmount: totals.discountAmount,
      amount: totals.goodsAmount,
    },
  ];
}
