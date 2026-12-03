import type { ColDef } from 'ag-grid-community';
import { uid, type DiscountTier } from '@foodland/shared';
import { EditableListGrid } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';
import { Checkbox, Form, Select } from '@/shared/ui';

const numberCell = {
  type: 'rightAligned',
  cellEditor: 'agNumberCellEditor',
  cellEditorParams: { min: 0 },
  valueFormatter: (p) => fmtNumber(p.value as number | null),
} satisfies ColDef<DiscountTier>;

const columns: ColDef<DiscountTier>[] = [
  { field: 'fromQuantity', headerName: 'Số lượng từ', width: 160, ...numberCell },
  { field: 'toQuantity', headerName: 'Số lượng đến', width: 160, ...numberCell },
  { field: 'rate', headerName: '% chiết khấu', flex: 1, ...numberCell },
];

const createTier = (): DiscountTier => ({ id: uid(), fromQuantity: null, toQuantity: null, rate: null });

interface ItemDiscountTabProps {
  enabled: boolean;
  tiers: DiscountTier[];
  onChange: (tiers: DiscountTier[]) => void;
}

/** Tab "2. Chiết khấu": bậc chiết khấu theo số lượng. */
export function ItemDiscountTab({ enabled, tiers, onChange }: ItemDiscountTabProps) {
  return (
    <>
      <div className="item-tab-line">
        <Form.Item name="hasDiscount" valuePropName="checked" noStyle>
          <Checkbox>Chiết khấu</Checkbox>
        </Form.Item>
        <span>Loại chiết khấu</span>
        {/* [GIẢ ĐỊNH] Ảnh chỉ thấy "Theo %"; chưa biết các loại khác. */}
        <Select value="percent" disabled={!enabled} style={{ width: 170 }} options={[{ value: 'percent', label: 'Theo %' }]} />
      </div>
      <EditableListGrid<DiscountTier>
        rows={tiers}
        columns={columns}
        createRow={createTier}
        onChange={onChange}
        readOnly={!enabled}
        height={190}
      />
      <div className="grid-count">Số dòng = {tiers.length}</div>
    </>
  );
}
