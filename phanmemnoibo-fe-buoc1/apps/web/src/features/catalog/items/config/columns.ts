import type { ColDef, ValueFormatterParams } from 'ag-grid-community';
import { ITEM_TYPE_LABELS, type ItemRow, type UnitConversion } from '@foodland/shared';
import { inactiveColumn } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';

/** Dòng của lưới danh sách; dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type ItemGridRow = ItemRow & { totalLabel?: string };

const money = (p: ValueFormatterParams) => fmtNumber(p.value as number | undefined);

const numberColumn = {
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  // Hàng lọc của MISA mặc định là "≤".
  filterParams: { defaultOption: 'lessThanOrEqual' },
  valueFormatter: money,
} satisfies ColDef;

/** Cột danh sách Vật tư hàng hóa, theo ảnh MISA. */
export function buildItemColumns({
  formatCategories,
  onToggleActive,
}: {
  formatCategories: (codes: string[]) => string;
  onToggleActive: (item: ItemRow) => void;
}): ColDef<ItemGridRow>[] {
  return [
    { field: 'code', headerName: 'Mã', width: 150, valueFormatter: (p) => p.data?.totalLabel ?? p.value },
    { field: 'name', headerName: 'Tên', width: 280 },
    {
      colId: 'type',
      headerName: 'Tính chất',
      width: 130,
      valueGetter: (p) => (p.data?.type ? ITEM_TYPE_LABELS[p.data.type] : ''),
    },
    {
      colId: 'categories',
      headerName: 'Nhóm VTHH',
      width: 160,
      valueGetter: (p) => formatCategories(p.data?.categoryCodes ?? []),
    },
    { field: 'unit', headerName: 'ĐVT chính', width: 100 },
    { field: 'salePrice1', headerName: 'Đơn giá bán 1', width: 120, ...numberColumn },
    { field: 'salePrice2', headerName: 'Đơn giá bán 2', width: 120, ...numberColumn },
    { field: 'salePrice3', headerName: 'Đơn giá bán 3', width: 120, ...numberColumn },
    { field: 'fixedSalePrice', headerName: 'Đơn giá cố định', width: 130, ...numberColumn },
    { field: 'stockQuantity', headerName: 'Số lượng tồn', width: 120, ...numberColumn },
    { field: 'stockValue', headerName: 'Giá trị tồn', width: 130, ...numberColumn },
    inactiveColumn<ItemGridRow>(onToggleActive),
  ];
}

export const conversionViewColumns: ColDef<UnitConversion>[] = [
  { field: 'unit', headerName: 'Đơn vị chuyển đổi', width: 150 },
  { field: 'rate', headerName: 'Tỷ lệ chuyển đổi', width: 140, type: 'rightAligned', valueFormatter: money },
  { colId: 'operator', headerName: 'Phép tính', width: 100, valueGetter: (p) => (!p.data?.operator ? '' : p.data.operator === '/' ? 'Chia' : 'Nhân') },
  { field: 'salePrice1', headerName: 'Đơn giá bán 1', width: 120, type: 'rightAligned', valueFormatter: money },
  { field: 'salePrice2', headerName: 'Đơn giá bán 2', width: 120, type: 'rightAligned', valueFormatter: money },
  { field: 'salePrice3', headerName: 'Đơn giá bán 3', width: 120, type: 'rightAligned', valueFormatter: money },
  { field: 'fixedSalePrice', headerName: 'Đơn giá cố định', flex: 1, minWidth: 130, type: 'rightAligned', valueFormatter: money },
];
