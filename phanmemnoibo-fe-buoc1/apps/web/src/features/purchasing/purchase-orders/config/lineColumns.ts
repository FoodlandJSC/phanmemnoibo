import type { ColDef } from 'ag-grid-community';
import type { PurchaseOrderLine } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';

interface BuildLineColumnsOptions {
  /** true: lưới trong form (sửa trực tiếp); false: lưới chi tiết chỉ xem ở trang danh sách. */
  editable: boolean;
  /** Danh sách mã hàng cho ô chọn Mã hàng khi sửa. */
  itemCodes?: string[];
}

const numberColumn: ColDef<PurchaseOrderLine> = {
  type: 'rightAligned',
  valueFormatter: (p) => fmtNumber(p.value as number),
};

const parseNumber = (p: { newValue: unknown }) => {
  const value = Number(p.newValue);
  return Number.isNaN(value) ? 0 : value;
};

/**
 * Cột lưới chi tiết dòng hàng, thứ tự theo MISA (nhìn từ ảnh):
 * Mã hàng, Tên hàng, Mã quy cách, ĐVT, Số lượng, Số lượng nhận, Đơn giá sau thuế, Đơn giá,
 * Thành tiền, Tỷ lệ CK (%), Tiền chiết khấu, % thuế GTGT, Tiền thuế GTGT.
 * Cột tiền tính tự động nên không cho sửa tay (công thức: xem computeLine trong @foodland/shared).
 */
export function buildLineColumns({ editable, itemCodes = [] }: BuildLineColumnsOptions): ColDef<PurchaseOrderLine>[] {
  return [
    {
      field: 'itemCode',
      headerName: 'Mã hàng',
      width: 150,
      editable,
      cellEditor: 'agSelectCellEditor',
      cellEditorParams: { values: ['', ...itemCodes] },
    },
    { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 220, editable },
    { field: 'specCode', headerName: 'Mã quy cách', width: 120, editable },
    { field: 'unit', headerName: 'ĐVT', width: 90, editable },
    {
      field: 'quantity',
      headerName: 'Số lượng',
      width: 110,
      ...numberColumn,
      editable,
      cellEditor: 'agNumberCellEditor',
      valueParser: parseNumber,
    },
    { field: 'receivedQuantity', headerName: 'Số lượng nhận', width: 130, ...numberColumn },
    { field: 'unitPriceAfterTax', headerName: 'Đơn giá sau thuế', width: 150, ...numberColumn },
    {
      field: 'unitPrice',
      headerName: 'Đơn giá',
      width: 120,
      ...numberColumn,
      editable,
      cellEditor: 'agNumberCellEditor',
      valueParser: parseNumber,
    },
    { field: 'amount', headerName: 'Thành tiền', width: 130, ...numberColumn },
    {
      field: 'discountRate',
      headerName: 'Tỷ lệ CK (%)',
      width: 120,
      ...numberColumn,
      editable,
      cellEditor: 'agNumberCellEditor',
      valueParser: parseNumber,
    },
    { field: 'discountAmount', headerName: 'Tiền chiết khấu', width: 140, ...numberColumn },
    {
      field: 'vatRate',
      headerName: '% thuế GTGT',
      width: 120,
      ...numberColumn,
      editable,
      cellEditor: 'agNumberCellEditor',
      valueParser: parseNumber,
    },
    { field: 'vatAmount', headerName: 'Tiền thuế GTGT', width: 140, ...numberColumn },
  ];
}
