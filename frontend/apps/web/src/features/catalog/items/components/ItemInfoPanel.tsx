import type { ItemRow, UnitConversion } from '@foodland/shared';
import { DetailGrid } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';
import { Tabs } from '@/shared/ui';
import { conversionViewColumns } from '../config/columns';
import { useItemImage } from '../hooks/useItems';

const NO_CONVERSIONS: UnitConversion[] = [];
const VIEW_COL_DEF = { filter: false, floatingFilter: false };

function Pairs({ rows }: { rows: [string, string][] }) {
  return (
    <dl>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Khung dưới danh sách: thông tin ngầm định và đơn vị chuyển đổi của dòng đang chọn. */
export function ItemInfoPanel({ item }: { item?: ItemRow }) {
  const num = (value: number | null | undefined) => (item ? fmtNumber(value) : '');
  const image = useItemImage(item?.hasImage ? item.id : undefined).data;

  const defaults = (
    <div className="item-info">
      <Pairs
        rows={[
          ['Kho ngầm định', item?.warehouseCode ?? ''],
          ['Tài khoản kho', item?.inventoryAccount ?? ''],
          ['TK doanh thu', item?.revenueAccount ?? ''],
          ['TK chi phí', item?.expenseAccount ?? ''],
          ['Tỷ lệ CKMH (%)', num(item?.purchaseDiscountRate)],
        ]}
      />
      <Pairs
        rows={[
          ['Đơn giá mua cố định', num(item?.purchasePrice)],
          ['Đơn giá bán', num(item?.salePrice1)],
          ['Thuế suất GTGT (%)', num(item?.vatRate)],
          ['Thuế suất thuế NK (%)', num(item?.importTaxRate)],
          ['Thuế suất thuế XK (%)', num(item?.exportTaxRate)],
        ]}
      />
      <Pairs
        rows={[
          ['Giá gốc gần nhất', num(item?.lastPurchase?.costBeforeTax)],
          ['Tiền thuế', num(item?.lastPurchase?.costTax)],
          ['Phí vận chuyển', num(item?.lastPurchase?.costShipping)],
          ['Giá nhập gần nhất', num(item?.lastPurchase?.cost)],
        ]}
      />
      <div className="item-info-image">
        <span>Hình ảnh</span>
        <div className="image-box">{item && image && <img src={image} alt={item.name} />}</div>
      </div>
    </div>
  );

  const conversions = (
    <div className="item-info">
      <DetailGrid<UnitConversion>
        rows={item?.unitConversions ?? NO_CONVERSIONS}
        columns={conversionViewColumns}
        labelField="unit"
        defaultColDef={VIEW_COL_DEF}
        getRowId={(row) => row.id}
      />
    </div>
  );

  return (
    <Tabs
      size="small"
      className="item-info-tabs"
      items={[
        { key: 'defaults', label: '1. Thông tin ngầm định', children: defaults },
        { key: 'units', label: '2. Đơn vị chuyển đổi', children: conversions },
      ]}
    />
  );
}
