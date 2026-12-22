import { useMemo, useState } from 'react';
import { useItemCategories } from '@/features/catalog/item-categories';
import { useDashboard } from '@/features/analytics/dashboard';
import { useItemStats } from '@/features/analytics/sales-stats';
import type { StockRow } from '@foodland/shared';
import { useStockOverview } from '@/features/inventory/stock';
import { ChartCard, DOWN, EChart, StatTile, UP, compact, full, tipHtml } from '@/shared/charts/ec';
import { DrillModal } from '../components/DrillModal';
import { ShareCard } from '../components/ShareCard';
import { money, pct, type FinanceCtx } from '../lib/common';
import { growthColumns, stockColumns, type GrowthRow } from '../lib/drillColumns';
import { rankedBars } from '../lib/options';

const NO_CATEGORY = 'Chưa phân nhóm hàng';
const signed = (value: number) => `${value > 0 ? '+' : ''}${compact(value)}`;

type Metric = 'revenue' | 'profit';
type Drill = { type: 'growth'; name: string } | { type: 'stock'; name: string } | null;

/** Tồn kho, số ngày tồn, hàng chậm bán, nhóm hàng và mặt hàng tăng giảm. */
export function StockTab({ ctx }: { ctx: FinanceCtx }) {
  const [metric, setMetric] = useState<Metric>('revenue');
  const [drill, setDrill] = useState<Drill>(null);
  const dash = useDashboard(ctx.dash);
  const stock = useStockOverview([], { from: ctx.params.from, to: ctx.params.to });
  const items = useItemStats(ctx.params);
  const categories = useItemCategories();
  const profitMetric: Metric = ctx.canProfit ? metric : 'revenue';

  const names = useMemo(() => new Map((categories.data ?? []).map((c) => [c.code, c.name])), [categories.data]);

  const byCategory = useMemo(() => {
    const totals = new Map<string, { value: number; rows: StockRow[] }>();
    for (const row of stock.data ?? []) {
      if (row.value <= 0) continue;
      const name = names.get(row.categoryCodes[0] ?? '') ?? NO_CATEGORY;
      const entry = totals.get(name) ?? { value: 0, rows: [] };
      entry.value += row.value;
      entry.rows.push(row);
      totals.set(name, entry);
    }
    return [...totals].sort((a, b) => b[1].value - a[1].value).map(([name, v]) => ({ name, value: v.value, rows: v.rows }));
  }, [stock.data, names]);

  const slow = useMemo(() => {
    const sold = new Set((items.data ?? []).filter((i) => i.revenue > 0).map((i) => i.itemId));
    const rows = (stock.data ?? []).filter((r) => r.value > 0 && !sold.has(r.id));
    return { count: rows.length, value: rows.reduce((sum, r) => sum + r.value, 0), top: [...rows].sort((a, b) => b.value - a.value).slice(0, 10) };
  }, [stock.data, items.data]);

  const growth = useMemo(() => {
    const pick = (i: { revenue: number; prevRevenue: number; profit: number | null; prevProfit: number | null }) =>
      profitMetric === 'revenue' ? [i.revenue, i.prevRevenue] : i.profit === null && i.prevProfit === null ? null : [i.profit ?? 0, i.prevProfit ?? 0];
    const cat = new Map<string, { cur: number; prev: number }>();
    const catItems = new Map<string, GrowthRow[]>();
    const goods: { name: string; cur: number; prev: number; delta: number }[] = [];
    for (const item of items.data ?? []) {
      const pair = pick(item);
      if (!pair) continue;
      const [cur, prev] = pair as [number, number];
      const key = item.categoryName || NO_CATEGORY;
      const row = cat.get(key) ?? { cur: 0, prev: 0 };
      row.cur += cur;
      row.prev += prev;
      cat.set(key, row);
      const list = catItems.get(key) ?? [];
      list.push({ id: item.itemId, name: item.name, code: item.code, cur, prev });
      catItems.set(key, list);
      goods.push({ name: item.name, cur, prev, delta: cur - prev });
    }
    const rank = <T extends { delta: number }>(list: T[]) => {
      const sorted = [...list].filter((x) => x.delta !== 0).sort((a, b) => b.delta - a.delta);
      return [...sorted.slice(0, 7), ...sorted.slice(Math.max(7, sorted.length - 7))];
    };
    const cats = rank([...cat].map(([name, v]) => ({ name, ...v, delta: v.cur - v.prev })));
    const topGoods = (() => {
      const sorted = [...goods].filter((x) => x.delta !== 0).sort((a, b) => b.delta - a.delta);
      return { up: sorted.filter((x) => x.delta > 0).slice(0, 8), down: sorted.filter((x) => x.delta < 0).slice(-8).reverse() };
    })();
    return { cats, topGoods, catItems };
  }, [items.data, profitMetric]);

  const cur = dash.data;
  if (!cur || !stock.data) return <div className="fa-loading">Đang tính số liệu...</div>;
  const value = cur.stock.value;
  const turns = value > 0 && cur.cogs > 0 ? cur.cogs / value : null;
  const daysOnHand = turns ? ctx.days / turns : null;
  const metricName = profitMetric === 'revenue' ? 'doanh thu' : 'lợi nhuận';
  const growTips = (list: { name: string; cur: number; prev: number; delta: number }[]) =>
    list.map((g) => tipHtml(g.name, [{ name: `Kỳ này`, value: money(g.cur) }, { name: 'Kỳ so sánh', value: money(g.prev) }, { name: 'Thay đổi', value: `${g.delta > 0 ? '+' : ''}${money(g.delta)}` }]));
  const chartOf = (list: { name: string; cur: number; prev: number; delta: number }[], aria: string, onPick?: (name: string) => void) =>
    list.length === 0 ? (
      <div className="fa-loading">Chưa có dữ liệu để so sánh.</div>
    ) : (
      <EChart
        ariaLabel={aria}
        height={Math.max(220, list.length * 30 + 20)}
        dim={items.isFetching}
        onSelect={onPick ? ({ dataIndex }) => onPick(list[dataIndex]!.name) : undefined}
        option={rankedBars({ labels: list.map((g) => g.name), values: list.map((g) => g.delta), tips: growTips(list), color: UP, negative: DOWN, diverging: true, format: signed })}
      />
    );
  const growthTable = (list: { name: string; cur: number; prev: number; delta: number }[]) => ({
    head: ['Tên', 'Kỳ này', 'Kỳ so sánh', 'Thay đổi'],
    rows: list.map((g) => [g.name, Math.round(g.cur), Math.round(g.prev), Math.round(g.delta)]),
  });

  return (
    <>
      <div className="fa-tiles">
        <StatTile label="Giá trị tồn kho" value={money(value)} note="Theo giá nhập, đến cuối kỳ" />
        {ctx.canProfit && <StatTile label="Số ngày tồn kho" value={daysOnHand === null ? '—' : `${full(daysOnHand)} ngày`} note="Kho hiện có đủ bán trong ngần ấy ngày nếu bán đều như kỳ này" />}
        <StatTile label="Hàng tồn nhưng không bán" value={`${full(slow.count)} mặt hàng`} note={`Giá trị tồn ${compact(slow.value)} đ, không có doanh thu trong kỳ`} />
        <StatTile label="Hàng cần chú ý" value={`${full(cur.stock.belowMin + cur.stock.negative)} mặt hàng`} note={`${full(cur.stock.belowMin)} dưới mức tối thiểu, ${full(cur.stock.negative)} tồn âm`} />
      </div>
      <div className="fa-seg" role="group" aria-label="Chỉ tiêu so sánh tăng giảm">
        <span>Xem tăng giảm theo</span>
        <button type="button" className={profitMetric === 'revenue' ? 'on' : ''} onClick={() => setMetric('revenue')}>
          Doanh thu
        </button>
        {ctx.canProfit && (
          <button type="button" className={profitMetric === 'profit' ? 'on' : ''} onClick={() => setMetric('profit')}>
            Lợi nhuận
          </button>
        )}
      </div>
      <div className="fa-grid">
        <ChartCard wide title={`Nhóm hàng tăng, giảm (${metricName})`} note="So với kỳ so sánh. Xanh là tăng, đỏ là giảm; hiện tối đa 7 nhóm tăng nhiều nhất và 7 nhóm giảm nhiều nhất. Bấm vào một cột để xem từng mặt hàng trong nhóm." table={growthTable(growth.cats)}>
          {chartOf(growth.cats, `Nhóm hàng tăng giảm theo ${metricName}`, (name) => setDrill({ type: 'growth', name }))}
        </ChartCard>
        <ChartCard title={`Mặt hàng tăng mạnh nhất (${metricName})`} note="Mức tăng so với kỳ so sánh." table={growthTable(growth.topGoods.up)}>
          {chartOf(growth.topGoods.up, 'Mặt hàng tăng mạnh nhất')}
        </ChartCard>
        <ChartCard title={`Mặt hàng giảm mạnh nhất (${metricName})`} note="Mức giảm so với kỳ so sánh." table={growthTable(growth.topGoods.down)}>
          {chartOf(growth.topGoods.down, 'Mặt hàng giảm mạnh nhất')}
        </ChartCard>
        <ShareCard
          title="Giá trị tồn kho theo nhóm hàng"
          note="Nhóm đầu tiên của từng mặt hàng. Vòng tròn cho thấy mỗi nhóm chiếm bao nhiêu phần tồn kho; thanh xếp hạng cho thấy các nhóm tồn nhiều nhất; bảng số có đủ mọi nhóm. Bấm vào một nhóm để xem các mặt hàng đang tồn trong nhóm."
          unit="Giá trị tồn"
          items={byCategory.map((c) => ({
            key: c.name,
            name: c.name,
            value: c.value,
            tip: tipHtml(c.name, [{ name: 'Giá trị tồn', value: money(c.value) }, { name: 'Số mặt hàng tồn', value: full(c.rows.length) }, { name: 'Tỷ trọng', value: `${((c.value / Math.max(value, 1)) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%` }]),
          }))}
          onPick={(item) => setDrill({ type: 'stock', name: item.key })}
          table={{ head: ['Nhóm hàng', 'Giá trị tồn', 'Số mặt hàng tồn', 'Tỷ trọng'], rows: byCategory.map((c) => [c.name, Math.round(c.value), c.rows.length, pct(c.value / Math.max(value, 1))]) }}
        />
        {slow.top.length > 0 && (
          <ChartCard title="Hàng tồn nhiều nhưng không bán" note="Mặt hàng còn tồn mà kỳ này không có doanh thu, xếp theo giá trị tồn: vốn đang nằm kho." table={{ head: ['Mặt hàng', 'Giá trị tồn', 'Số lượng'], rows: slow.top.map((r) => [r.name, Math.round(r.value), r.quantity]) }}>
            <EChart
              ariaLabel="Hàng tồn nhưng không bán"
              height={Math.max(220, slow.top.length * 30 + 20)}
              option={rankedBars({ labels: slow.top.map((r) => r.name), values: slow.top.map((r) => r.value), color: '#f18a59', tips: slow.top.map((r) => tipHtml(r.name, [{ name: 'Giá trị tồn', value: money(r.value) }, { name: 'Số lượng', value: `${full(r.quantity)} ${r.unit}` }], r.code)) })}
            />
          </ChartCard>
        )}
      </div>
      <p className="fa-foot">
        Số ngày tồn kho = giá trị tồn kho cuối kỳ chia giá nhập hàng bán bình quân mỗi ngày trong kỳ. Đây là ước tính theo tồn cuối kỳ, không phải bình quân đầu và cuối kỳ. Mặt hàng "không bán" là mặt hàng không có doanh thu trong kỳ đang xem.
      </p>
      {drill?.type === 'growth' && (
        <DrillModal
          title={`Nhóm hàng ${drill.name}`}
          note={`Từng mặt hàng của nhóm: ${metricName} kỳ này so với kỳ so sánh, mặt hàng tăng nhiều nhất ở trên cùng.`}
          onClose={() => setDrill(null)}
          columns={growthColumns(profitMetric === 'revenue' ? 'Doanh thu' : 'Lợi nhuận')}
          rows={[...(growth.catItems.get(drill.name) ?? [])].sort((a, b) => b.cur - b.prev - (a.cur - a.prev))}
          rowKey={(r) => r.id}
        />
      )}
      {drill?.type === 'stock' && (
        <DrillModal
          title={`Hàng đang tồn: nhóm ${drill.name}`}
          note="Các mặt hàng còn tồn trong nhóm, xếp theo giá trị tồn."
          onClose={() => setDrill(null)}
          columns={stockColumns}
          rows={[...(byCategory.find((c) => c.name === drill.name)?.rows ?? [])].sort((a, b) => b.value - a.value)}
          rowKey={(r) => r.id}
          footer={`Tổng giá trị tồn ${full(byCategory.find((c) => c.name === drill.name)?.value ?? 0)} đ`}
        />
      )}
    </>
  );
}
