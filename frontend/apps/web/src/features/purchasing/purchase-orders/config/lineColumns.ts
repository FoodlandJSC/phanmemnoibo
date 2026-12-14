import type { ColDef } from 'ag-grid-community';
import { computeTotals, type ItemRow, type PurchaseOrderLine } from '@foodland/shared';
import { itemLookup } from '@/features/catalog/items';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { RemoveLineCell } from '../components/RemoveLineCell';

interface BuildLineColumnsOptions {
  /** true: lưới trong form (sửa trực tiếp); false: lưới chi tiết chỉ xem ở trang danh sách. */
  editable: boolean;
  /** Vật tư chọn được ở ô "Mã hàng". */
  items?: ItemRow[];
  onAddItem?: (lineId: string) => void;
  /** Danh sách mã kho cho ô chọn Kho khi sửa. */
  warehouseCodes?: string[];
  /** Có truyền thì thêm cột nút xóa dòng. */
  onRemove?: (id: string) => void;
}

const numberColumn: ColDef<PurchaseOrderLine> = {
  type: 'rightAligned',
  valueFormatter: (p) => fmtNumber(p.value as number | undefined),
};

const parseNumber = (p: { newValue: unknown }) => {
  const value = Number(p.newValue);
  return Number.isNaN(value) ? 0 : value;
};

/** Dòng tổng ghim ở đáy lưới, giá trị nằm thẳng dưới cột. Cột không cộng tổng để trống. */
export function buildLineTotalRow(lines: PurchaseOrderLine[]): PurchaseOrderLine {
  const totals = computeTotals(lines);
  return {
    id: '__total__',
    itemCode: `Số dòng = ${lines.length}`,
    quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
    receivedQuantity: lines.reduce((sum, line) => sum + line.receivedQuantity, 0),
    amount: totals.goodsAmount,
    discountAmount: totals.discountAmount,
    vatAmount: totals.vatAmount,
  } as PurchaseOrderLine;
}

/**
 * Cột lưới chi tiết dòng hàng, thứ tự theo MISA (nhìn từ ảnh):
 * Mã hàng, Tên hàng, Mã quy cách, ĐVT, Số lượng, Số lượng nhận, Đơn giá sau thuế, Đơn giá,
 * Thành tiền, Tỷ lệ CK (%), Tiền chiết khấu, % thuế GTGT, Tiền thuế GTGT.
 * Sau đó là Kho và Ngày dự kiến nhận ([GIẢ ĐỊNH] vị trí: lưới MISA không có hai cột này).
 * Cột tiền tính tự động nên không cho sửa tay (công thức: xem computeLine trong @foodland/shared).
 */
export function buildLineColumns({
  editable,
  items = [],
  onAddItem,
  warehouseCodes = [],
  onRemove,
}: BuildLineColumnsOptions): ColDef<PurchaseOrderLine>[] {
  // Dòng tổng (ghim ở đáy lưới) không cho sửa.
  const canEdit: ColDef<PurchaseOrderLine>['editable'] = (p) => editable && !p.node.rowPinned;
  const numberInput: ColDef<PurchaseOrderLine> = {
    ...numberColumn,
    editable: canEdit,
    cellEditor: 'agNumberCellEditor',
    valueParser: parseNumber,
  };
  // Trong form ghim hai cột đầu như MISA để kéo ngang vẫn biết đang ở dòng nào.
  const pinned = editable ? ('left' as const) : undefined;

  const columns: ColDef<PurchaseOrderLine>[] = [
    {
      field: 'itemCode',
      headerName: 'Mã hàng',
      width: 150,
      pinned,
      editable: canEdit,
      ...itemLookup(items, onAddItem),
    },
    {
      field: 'itemName',
      headerName: 'Tên hàng',
      ...(editable ? { width: 240 } : { flex: 1, minWidth: 220 }),
      pinned,
      editable: canEdit,
    },
    { field: 'specCode', headerName: 'Mã quy cách', width: 120, editable: canEdit },
    { field: 'unit', headerName: 'ĐVT', width: 90, editable: canEdit },
    { field: 'quantity', headerName: 'Số lượng', width: 110, ...numberInput },
    { field: 'receivedQuantity', headerName: 'Số lượng nhận', width: 130, ...numberColumn },
    { field: 'unitPriceAfterTax', headerName: 'Đơn giá sau thuế', width: 150, ...numberColumn },
    { field: 'unitPrice', headerName: 'Đơn giá', width: 120, ...numberInput },
    { field: 'amount', headerName: 'Thành tiền', width: 130, ...numberColumn },
    { field: 'discountRate', headerName: 'Tỷ lệ CK (%)', width: 120, ...numberInput },
    { field: 'discountAmount', headerName: 'Tiền chiết khấu', width: 140, ...numberColumn },
    { field: 'vatRate', headerName: '% thuế GTGT', width: 120, ...numberInput },
    { field: 'vatAmount', headerName: 'Tiền thuế GTGT', width: 140, ...numberColumn },
    {
      field: 'warehouseCode',
      headerName: 'Kho',
      width: 110,
      editable: canEdit,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: ['', ...warehouseCodes] },
    },
    {
      field: 'expectedDate',
      headerName: 'Ngày dự kiến nhận',
      width: 160,
      editable: canEdit,
      cellDataType: 'dateString',
      valueFormatter: (p) => fmtDate(p.value as string | null | undefined),
      cellStyle: { textAlign: 'center' },
      headerClass: 'header-center',
    },
  ];

  if (onRemove) {
    columns.push({
      colId: 'remove',
      headerName: '',
      width: 46,
      pinned: 'right',
      sortable: false,
      resizable: false,
      cellRenderer: RemoveLineCell,
      cellRendererParams: { onRemove },
    });
  }
  return columns;
}
