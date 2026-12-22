import { useMemo, useState } from 'react';
import type { ColDef, RowSelectionOptions } from 'ag-grid-community';
import { comparisonRange, ITEM_BCG_ORDER, type ItemBcg, type ItemStat } from '@foodland/shared';
import { BcgTiles, bcgColumns, useCanSeeProfit, useItemStats, withoutProfit } from '@/features/analytics/sales-stats';
import { DetailGrid } from '@/shared/grid';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { DashCard } from './DashCard';

/** Cột trên Bàn làm việc: gọn hơn tab Phân loại hàng (bỏ cột kỳ so sánh từng phần), vẫn đủ số lượng, giá, tổng nhập, tổng bán, lợi nhuận. */
const SHOWN_COLUMNS = new Set(['rank', 'code', 'name', 'categoryName', 'unit', 'bcg', 'quantity', 'avgPrice', 'avgCost', 'revenue', 'cost', 'profit', 'margin', 'prevProfit', 'profitChange', 'profitPercent']);
const COLUMNS: ColDef<ItemStat>[] = bcgColumns.filter((c) => SHOWN_COLUMNS.has((c.field as string | undefined) ?? c.colId ?? ''));
const SUMS: (keyof ItemStat & string)[] = ['revenue', 'cost', 'profit', 'prevProfit'];
const COL_DEF: ColDef = {};
const SELECTION: RowSelectionOptions = { mode: 'singleRow', checkboxes: false, enableClickSelection: true };
const itemId = (row: ItemStat) => row.itemId;

/**
 * Khung này luôn so quý này với quý trước, không theo kỳ đang chọn: kỳ "đầu năm" không có kỳ so sánh nên mọi hàng đều thành "tăng".
 * Cùng bố cục với tab Phân loại hàng ở Thống kê bán hàng: bốn ô chọn loại, bên dưới là bảng đủ mọi mặt hàng của loại đó.
 */
export function BcgCard() {
  const canSeeProfit = useCanSeeProfit();
  const [bcg, setBcg] = useState<ItemBcg | null>(null);
  const [from, to] = getPeriodRange('thisQuarter');
  const params = useMemo(() => ({ from: from.format(ISO_DATE), to: to.format(ISO_DATE), compare: 'previous' as const }), [from, to]);
  const items = useItemStats(params);
  const [prevFrom, prevTo] = comparisonRange(params.from, params.to, 'previous');

  const columns = useMemo(() => withoutProfit(COLUMNS, canSeeProfit), [canSeeProfit]);
  const classified = useMemo(() => (items.data ?? []).filter((i) => i.bcg !== null), [items.data]);
  // Xếp theo loại (lãi cao trước), trong loại thì lợi nhuận lớn trước.
  const rows = useMemo(
    () =>
      [...(bcg ? classified.filter((i) => i.bcg === bcg) : classified)].sort(
        (a, b) => ITEM_BCG_ORDER.indexOf(a.bcg as ItemBcg) - ITEM_BCG_ORDER.indexOf(b.bcg as ItemBcg) || (b.profit ?? 0) - (a.profit ?? 0),
      ),
    [classified, bcg],
  );

  return (
    <DashCard
      wide
      title="Phân loại mặt hàng theo lợi nhuận"
      // Mở thẳng tab Phân loại hàng, giữ loại đang chọn.
      to={`/ban-lam-viec/thong-ke-ban-hang?tab=bcg${bcg ? `&loai=${bcg}` : ''}`}
      note={`Quý này (${fmtDate(params.from)} - ${fmtDate(params.to)}) so với quý trước (${fmtDate(prevFrom)} - ${fmtDate(prevTo)}). Chọn một loại để xem đủ mặt hàng của loại đó; kéo thanh cuộn để xem tiếp.`}
    >
      <BcgTiles items={classified} value={bcg} onChange={setBcg} canSeeProfit={canSeeProfit} />
      <div className="bcg-dash-grid">
        <DetailGrid<ItemStat>
          rows={rows}
          columns={columns}
          labelField="code"
          sumFields={SUMS}
          defaultColDef={COL_DEF}
          getRowId={itemId}
          rowSelection={SELECTION}
          loading={items.isFetching}
        />
      </div>
    </DashCard>
  );
}
