import { ITEM_BCG_HINTS, ITEM_BCG_LABELS, ITEM_BCG_ORDER, type ItemBcg, type ItemStat } from '@foodland/shared';
import { fmtNumber } from '@/shared/lib/format';

interface BcgTilesProps {
  items: ItemStat[];
  value: ItemBcg | null;
  onChange: (next: ItemBcg | null) => void;
  /** Chỉ người được xem lợi nhuận mới thấy tổng lợi nhuận của từng loại. */
  canSeeProfit: boolean;
}

/** Bốn ô phân loại hàng: bấm một ô để lọc danh sách, bấm lại để bỏ lọc. */
export function BcgTiles({ items, value, onChange, canSeeProfit }: BcgTilesProps) {
  return (
    <div className="bcg-tiles">
      {ITEM_BCG_ORDER.map((key) => {
        const list = items.filter((i) => i.bcg === key);
        const profit = list.reduce((sum, i) => sum + (i.profit ?? 0), 0);
        return (
          <button key={key} type="button" className={`bcg-tile bcg-tile-${key}`} aria-pressed={value === key} onClick={() => onChange(value === key ? null : key)}>
            <span className="bcg-tile-head">
              <b>{ITEM_BCG_LABELS[key]}</b>
              <strong>{fmtNumber(list.length)}</strong>
            </span>
            <span className="bcg-tile-rule">{ITEM_BCG_HINTS[key].rule}</span>
            <span className="bcg-tile-advice">{ITEM_BCG_HINTS[key].advice}</span>
            {canSeeProfit && <span className="bcg-tile-profit">Lợi nhuận: {fmtNumber(Math.round(profit))}</span>}
          </button>
        );
      })}
    </div>
  );
}
