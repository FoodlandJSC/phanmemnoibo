import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import { computeQuotationTotals, createEmptyQuotationLine, type ItemRow, type QuotationLine } from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type QuotationLineRow = QuotationLine & { totalLabel?: string };
type Column = ColDef<QuotationLineRow>;
type Field = keyof QuotationLine;

export interface QuotationColumnOptions {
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

/** Cột "Hàng tiền" theo ảnh MISA; dòng tổng để trống ô tích. */
export function quotationColumns({ editable, items = [], onAddItem }: QuotationColumnOptions): Column[] {
  return [
    {
      field: 'itemCode',
      headerName: 'Mã hàng',
      width: 150,
      pinned: 'left',
      editable,
      // Báo giá là của bán hàng nên bảng chọn có cả giá bán.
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
    money('amount', 'Thành tiền'),
    money('discountRate', 'Tỷ lệ CK', editable, 110),
    money('discountAmount', 'Tiền chiết khấu', false, 140),
    money('vatRate', '% thuế GTGT', editable, 120),
    money('vatAmount', 'Tiền thuế GTGT', false, 150),
  ];
}

export function quotationTotalRow(lines: QuotationLine[]): QuotationLineRow[] {
  const totals = computeQuotationTotals(lines);
  return [
    {
      ...createEmptyQuotationLine(),
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      quantity: totals.quantity,
      unitPrice: null as unknown as number,
      amount: totals.goodsAmount,
      discountRate: null as unknown as number,
      discountAmount: totals.discountAmount,
      vatRate: null as unknown as number,
      vatAmount: totals.vatAmount,
    },
  ];
}
