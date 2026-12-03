import { useMemo } from 'react';
import { InfoCircleOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { uid, type UnitConversion } from '@foodland/shared';
import { EditableListGrid } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';

const createConversion = (): UnitConversion => ({
  id: uid(),
  unit: '',
  rate: 1,
  operator: '*',
  salePrice1: 0,
  salePrice2: 0,
  salePrice3: 0,
  fixedSalePrice: 0,
});

const OPERATOR_LABEL = { '*': 'Nhân', '/': 'Chia' } as const;

const numberCell = {
  type: 'rightAligned',
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: (p) => fmtNumber(p.value as number | null),
} satisfies ColDef<UnitConversion>;

/** "1 Thùng = 24 * Lon": diễn giải tự sinh từ tỷ lệ và phép tính. */
function describe(row: UnitConversion, mainUnit: string) {
  if (!row.unit || !row.rate || !mainUnit) return '';
  const rate = fmtNumber(row.rate);
  return row.operator === '*' ? `1 ${row.unit} = ${rate} ${mainUnit}` : `1 ${row.unit} = 1/${rate} ${mainUnit}`;
}

interface ItemUnitsTabProps {
  unitNames: string[];
  mainUnit: string;
  rows: UnitConversion[];
  onChange: (rows: UnitConversion[]) => void;
}

/** Tab "3. Đơn vị chuyển đổi". */
export function ItemUnitsTab({ unitNames, mainUnit, rows, onChange }: ItemUnitsTabProps) {
  // Mảng tên được tạo lại mỗi lần render nên so theo nội dung.
  const unitKey = unitNames.filter((u) => u !== mainUnit).join('\n');
  const columns = useMemo<ColDef<UnitConversion>[]>(
    () => [
      { colId: 'index', headerName: 'STT', width: 56, editable: false, valueGetter: (p) => (p.node?.rowIndex ?? 0) + 1 },
      {
        field: 'unit',
        headerName: 'Đơn vị chuyển đổi',
        width: 150,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: unitKey.split('\n') },
      },
      { field: 'rate', headerName: 'Tỷ lệ chuyển đổi về ĐVT chính', width: 210, ...numberCell },
      {
        field: 'operator',
        headerName: 'Phép tính chuyển đổi',
        width: 160,
        cellEditor: 'agSelectCellEditor',
        cellEditorParams: { values: ['*', '/'], valueListMaxHeight: 120 },
        valueFormatter: (p) => OPERATOR_LABEL[p.value as '*' | '/'] ?? '',
      },
      { colId: 'description', headerName: 'Mô tả', width: 180, editable: false, valueGetter: (p) => (p.data ? describe(p.data, mainUnit) : '') },
      { field: 'salePrice1', headerName: 'Đơn giá bán 1', width: 120, ...numberCell },
      { field: 'salePrice2', headerName: 'Đơn giá bán 2', width: 120, ...numberCell },
      { field: 'salePrice3', headerName: 'Đơn giá bán 3', width: 120, ...numberCell },
      { field: 'fixedSalePrice', headerName: 'Đơn giá cố định', width: 130, ...numberCell },
    ],
    [mainUnit, unitKey],
  );

  return (
    <>
      <div className="item-tab-note">
        <InfoCircleOutlined />
        <span>
          Trường hợp vật tư, hàng hóa sử dụng đơn vị tính khác nhau khi nhập/xuất thì khai báo thêm các đơn vị tính ở đây.
          <br />
          VD: 1 tạ = 100 kg, 1 két bia = 20 chai, ...
        </span>
      </div>
      <EditableListGrid<UnitConversion>
        rows={rows}
        columns={columns}
        createRow={createConversion}
        onChange={onChange}
        height={170}
      />
      <div className="grid-count">Số dòng = {rows.length}</div>
    </>
  );
}
