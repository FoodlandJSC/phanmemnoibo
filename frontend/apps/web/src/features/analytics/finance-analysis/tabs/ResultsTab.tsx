import { useMemo, useState } from 'react';
import type { BreakdownRow } from '@foodland/shared';
import { useDashboard } from '@/features/analytics/dashboard';
import { useBreakdown, useItemStats, useSalesOverview } from '@/features/analytics/sales-stats';
import { ChartCard, DOWN, EChart, SERIES, StatTile, compact, full, tipHtml } from '@/shared/charts/ec';
import { fmtDate } from '@/shared/lib/format';
import { ShareCard, type ShareItem } from '../components/ShareCard';
import { CategoryItemsDrill, ChannelDrill } from '../components/SalesDrills';
import { deltaPoints, deltaTile, monthLabels, monthTitle, money, pct, sumOf, type FinanceCtx } from '../lib/common';
import { pairedBars, timeSeries } from '../lib/options';

const NO_CATEGORY = 'Chưa phân nhóm hàng';
/** `[ĐỀ XUẤT]` mặt hàng có biên lợi nhuận dưới mức này (hoặc bán lỗ) được coi là lãi mỏng. */
const THIN_MARGIN = 0.05;

type Drill = { type: 'category'; name: string } | { type: 'channel'; row: BreakdownRow } | { type: 'band'; key: string } | null;

/** Doanh thu, giá nhập (chi phí), lợi nhuận và biên lợi nhuận. */
export function ResultsTab({ ctx }: { ctx: FinanceCtx }) {
  const [drill, setDrill] = useState<Drill>(null);
  const current = useDashboard(ctx.dash);
  const previous = useDashboard(ctx.prevDash);
  const overview = useSalesOverview(ctx.params);
  const items = useItemStats(ctx.params);
  const channels = useBreakdown(ctx.params, 'channel');
  const busy = current.isFetching || previous.isFetching;
  const cur = current.data;
  const prev = previous.data;

  const figures = useMemo(() => {
    if (!cur || !prev) return null;
    const costed = cur.revenue - cur.uncostedRevenue;
    const prevCosted = prev.revenue - prev.uncostedRevenue;
    const profit = costed - cur.cogs;
    const prevProfit = prevCosted - prev.cogs;
    return {
      revenue: cur.revenue,
      prevRevenue: prev.revenue,
      cogs: cur.cogs,
      prevCogs: prev.cogs,
      profit,
      prevProfit,
      margin: costed > 0 ? profit / costed : null,
      prevMargin: prevCosted > 0 ? prevProfit / prevCosted : null,
      uncosted: cur.uncostedRevenue,
    };
  }, [cur, prev]);

  const monthly = useMemo(() => {
    if (!cur || !prev) return null;
    // Tháng cuối chưa hết (kỳ đang chạy) thì ghi dấu * để không đọc nhầm là doanh thu giảm.
    const last = cur.months.at(-1);
    const lastDay = last ? new Date(Number(last.key.slice(0, 4)), Number(last.key.slice(5)), 0).getDate() : 0;
    const partial = !!last && last.key === cur.asOf.slice(0, 7) && Number(cur.asOf.slice(8)) < lastDay;
    const labels = monthLabels(cur.months).map((l, i, all) => (partial && i === all.length - 1 ? `${l}*` : l));
    const prevLabels = monthLabels(prev.months);
    const aligned = prev.months.length === cur.months.length;
    const profit = cur.months.map((m) => m.revenue - m.uncosted - m.cogs);
    const margin = cur.months.map((m, i) => (m.revenue - m.uncosted > 0 ? profit[i]! / (m.revenue - m.uncosted) : null));
    return { labels, prevLabels, titles: cur.months.map((m) => monthTitle(m.key) + (partial && m === last ? ` (đến ${fmtDate(cur.asOf)})` : '')), aligned, profit, margin, partial };
  }, [cur, prev]);

  /** Nhóm hàng: lợi nhuận với người xem được lợi nhuận, doanh thu với người còn lại. */
  const categories = useMemo(() => {
    const byName = new Map<string, { revenue: number; costedRevenue: number; cost: number; profit: number; hasProfit: boolean }>();
    for (const item of items.data ?? []) {
      const key = item.categoryName || NO_CATEGORY;
      const row = byName.get(key) ?? { revenue: 0, costedRevenue: 0, cost: 0, profit: 0, hasProfit: false };
      row.revenue += item.revenue;
      row.costedRevenue += item.revenue - item.uncostedRevenue;
      row.cost += item.cost ?? 0;
      if (item.profit !== null) {
        row.profit += item.profit;
        row.hasProfit = true;
      }
      byName.set(key, row);
    }
    const list = [...byName].map(([name, v]) => ({ name, ...v }));
    // Đủ mọi nhóm (bảng số cần hết); biểu đồ tự lấy top.
    return ctx.canProfit ? list.filter((c) => c.hasProfit).sort((a, b) => b.profit - a.profit) : list.filter((c) => c.revenue > 0).sort((a, b) => b.revenue - a.revenue);
  }, [items.data, ctx.canProfit]);

  const itemRanks = useMemo(() => {
    const rows = (items.data ?? []).filter((i) => i.profit !== null);
    const margin = (i: (typeof rows)[number]) => (i.revenue - i.uncostedRevenue > 0 ? i.profit! / (i.revenue - i.uncostedRevenue) : null);
    const top = [...rows].sort((a, b) => b.profit! - a.profit!).filter((i) => i.profit! > 0);
    const thin = rows
      .filter((i) => i.revenue - i.uncostedRevenue >= 1_000_000 && (margin(i) ?? 1) < THIN_MARGIN)
      .sort((a, b) => a.profit! - b.profit!);
    return { top, thin, margin };
  }, [items.data]);

  /** Mức biên lợi nhuận của từng mặt hàng đã có giá nhập; vòng tròn chia doanh thu theo các mức này. */
  const marginBands = useMemo(() => {
    const defs = [
      { key: 'loss', label: 'Bán lỗ (biên dưới 0%)', color: DOWN, test: (m: number) => m < 0 },
      { key: 'thin', label: `Lãi mỏng (0% đến ${pct(THIN_MARGIN, 0)})`, color: '#f18a59', test: (m: number) => m >= 0 && m < THIN_MARGIN },
      { key: 'low', label: `Lãi ${pct(THIN_MARGIN, 0)} đến 15%`, color: '#9bd3b0', test: (m: number) => m >= THIN_MARGIN && m < 0.15 },
      { key: 'mid', label: 'Lãi 15% đến 30%', color: '#4fb383', test: (m: number) => m >= 0.15 && m < 0.3 },
      { key: 'high', label: 'Lãi từ 30% trở lên', color: '#1f8a5b', test: (m: number) => m >= 0.3 },
    ];
    const rows = (items.data ?? []).filter((i) => i.profit !== null && i.revenue - i.uncostedRevenue > 0);
    const bands = defs
      .map((d) => {
        const list = rows.filter((i) => d.test(itemRanks.margin(i) ?? 0));
        return { key: d.key, label: d.label, color: d.color, items: list, revenue: list.reduce((sum, i) => sum + i.revenue - i.uncostedRevenue, 0), profit: list.reduce((sum, i) => sum + i.profit!, 0) };
      })
      .filter((b) => b.items.length > 0 && b.revenue > 0);
    return { bands, total: bands.reduce((sum, b) => sum + b.revenue, 0) };
  }, [items.data, itemRanks]);

  if (!cur || !prev || !figures || !monthly) return <div className="fa-loading">Đang tính số liệu...</div>;
  const f = figures;
  const order = overview.data;
  const avgOrder = order && order.current.orders > 0 ? order.current.revenue / order.current.orders : null;
  const prevAvgOrder = order && order.previous.orders > 0 ? order.previous.revenue / order.previous.orders : null;
  const channelRows = (channels.data ?? []).filter((c) => c.revenue > 0);
  const metricName = ctx.canProfit ? 'Lợi nhuận' : 'Doanh thu';
  const itemTip = (i: NonNullable<typeof items.data>[number]) =>
    tipHtml(i.name, [
      { name: 'Số lượng', value: `${full(i.quantity)} ${i.unit}` },
      { name: 'Tổng bán', value: money(i.revenue) },
      ...(i.cost !== null ? [{ name: 'Tổng nhập', value: money(i.cost) }] : []),
      { name: 'Lợi nhuận', value: i.profit === null ? '—' : money(i.profit) },
      { name: 'Biên lợi nhuận', value: pct(itemRanks.margin(i)) },
    ], i.code);

  return (
    <>
      <div className="fa-tiles">
        <StatTile label="Doanh thu" value={money(f.revenue)} delta={deltaTile(f.revenue, f.prevRevenue)} note={`Kỳ trước ${compact(f.prevRevenue)}`} trend={cur.months.map((m) => m.revenue)} />
        {ctx.canProfit && (
          <>
            <StatTile label="Giá nhập (chi phí)" value={money(f.cogs)} delta={deltaTile(f.cogs, f.prevCogs, null)} note={`Kỳ trước ${compact(f.prevCogs)}`} trend={cur.months.map((m) => m.cogs)} />
            <StatTile label="Lợi nhuận" value={money(f.profit)} delta={deltaTile(f.profit, f.prevProfit)} note={`Kỳ trước ${compact(f.prevProfit)}`} trend={monthly.profit} />
            <StatTile label="Biên lợi nhuận" value={pct(f.margin)} delta={deltaPoints(f.margin, f.prevMargin)} note={`Kỳ trước ${pct(f.prevMargin)}`} trend={monthly.margin.map((v) => v ?? 0)} />
          </>
        )}
        <StatTile label="Số đơn bán" value={full(order?.current.orders ?? 0)} delta={order ? deltaTile(order.current.orders, order.previous.orders) : null} note={`Kỳ trước ${full(order?.previous.orders ?? 0)}`} />
        <StatTile label="Giá trị trung bình mỗi đơn" value={avgOrder === null ? '—' : money(avgOrder)} delta={avgOrder !== null && prevAvgOrder !== null ? deltaTile(avgOrder, prevAvgOrder) : null} />
      </div>

      <div className="fa-grid">
        <ChartCard
          wide
          title={ctx.canProfit ? 'Doanh thu, giá nhập và lợi nhuận theo tháng' : 'Doanh thu theo tháng'}
          note={
            <>
              {ctx.canProfit ? 'Lợi nhuận = doanh thu (chưa thuế) trừ giá nhập, chỉ tính hàng đã xuất kho có giá nhập.' : 'Doanh thu chưa thuế.'}
              {monthly.partial && ' Tháng có dấu * mới tính đến hết ngày hôm nay nên thấp hơn các tháng trọn vẹn.'}
            </>
          }
          legend={[{ label: 'Doanh thu', color: SERIES[0] }, ...(ctx.canProfit ? [{ label: 'Giá nhập', color: SERIES[1] }, { label: 'Lợi nhuận', color: SERIES[2], kind: 'line' as const }] : [])]}
          table={{
            head: ['Tháng', 'Doanh thu', ...(ctx.canProfit ? ['Giá nhập', 'Lợi nhuận'] : [])],
            rows: cur.months.map((m, i) => [monthly.labels[i]!, Math.round(m.revenue), ...(ctx.canProfit ? [Math.round(m.cogs), Math.round(monthly.profit[i]!)] : [])]),
          }}
        >
          <EChart
            ariaLabel="Doanh thu, giá nhập và lợi nhuận theo tháng"
            height={300}
            dim={busy}
            option={timeSeries({
              labels: monthly.labels,
              titles: monthly.titles,
              series: [
                { name: 'Doanh thu', color: SERIES[0], type: 'bar', data: cur.months.map((m) => m.revenue) },
                ...(ctx.canProfit
                  ? [
                      { name: 'Giá nhập', color: SERIES[1], type: 'bar' as const, data: cur.months.map((m) => m.cogs) },
                      { name: 'Lợi nhuận', color: SERIES[2], type: 'line' as const, data: monthly.profit },
                    ]
                  : []),
              ],
            })}
          />
        </ChartCard>

        <ChartCard
          title="Tổng kỳ này so với kỳ so sánh"
          note="Cột xanh là kỳ đang xem, cột xám là kỳ so sánh."
          legend={[{ label: 'Kỳ này', color: SERIES[0] }, { label: 'Kỳ so sánh', color: '#bcc2c9' }]}
          table={{
            head: ['Chỉ tiêu', 'Kỳ này', 'Kỳ so sánh'],
            rows: [['Doanh thu', Math.round(f.revenue), Math.round(f.prevRevenue)], ...(ctx.canProfit ? [['Giá nhập', Math.round(f.cogs), Math.round(f.prevCogs)], ['Lợi nhuận', Math.round(f.profit), Math.round(f.prevProfit)]] : [])],
          }}
        >
          <EChart
            ariaLabel="So sánh doanh thu, giá nhập, lợi nhuận với kỳ so sánh"
            dim={busy}
            option={pairedBars({
              categories: ['Doanh thu', ...(ctx.canProfit ? ['Giá nhập', 'Lợi nhuận'] : [])],
              current: [f.revenue, ...(ctx.canProfit ? [f.cogs, f.profit] : [])],
              previous: [f.prevRevenue, ...(ctx.canProfit ? [f.prevCogs, f.prevProfit] : [])],
              currentName: 'Kỳ này',
              previousName: 'Kỳ so sánh',
            })}
          />
        </ChartCard>

        {monthly.aligned && (
          <ChartCard
            title="Doanh thu từng tháng so với kỳ so sánh"
            note="Mỗi cặp cột là một tháng của kỳ này (xanh) và tháng tương ứng của kỳ so sánh (xám); tên tháng so sánh ghi ngay dưới cặp cột."
            legend={[{ label: 'Kỳ này', color: SERIES[0] }, { label: 'Kỳ so sánh', color: '#bcc2c9' }]}
            table={{ head: ['Tháng', 'Kỳ này', 'Kỳ so sánh'], rows: cur.months.map((m, i) => [`${monthly.labels[i]!} so ${monthly.prevLabels[i]!}`, Math.round(m.revenue), Math.round(prev.months[i]!.revenue)]) }}
          >
            <EChart
              ariaLabel="Doanh thu từng tháng so với kỳ so sánh"
              dim={busy}
              option={pairedBars({
                categories: cur.months.map((_, i) => `${monthly.labels[i]!} so ${monthly.prevLabels[i]!}`),
                current: cur.months.map((m) => m.revenue),
                previous: prev.months.map((m) => m.revenue),
                currentName: 'Kỳ này',
                previousName: 'Kỳ so sánh',
              })}
            />
          </ChartCard>
        )}

        {ctx.canProfit && itemRanks.top.length > 0 && (
          <ShareCard
            title="Mặt hàng lãi cao nhất"
            note="Mỗi mặt hàng chiếm bao nhiêu phần trăm tổng lợi nhuận, kèm thanh xếp hạng các mặt hàng lãi lớn nhất. Rê chuột để xem số lượng, tổng bán, tổng nhập; bảng số có đủ mọi mặt hàng."
            unit="Lợi nhuận"
            items={itemRanks.top.map((i): ShareItem => ({ key: i.itemId, name: i.name, value: i.profit!, tip: itemTip(i) }))}
            dim={items.isFetching}
            table={{
              head: ['Mặt hàng', 'Tổng bán', 'Tổng nhập', 'Lợi nhuận', 'Biên'],
              rows: itemRanks.top.map((i) => [i.name, Math.round(i.revenue), Math.round(i.cost ?? 0), Math.round(i.profit!), pct(itemRanks.margin(i))]),
            }}
          />
        )}

        {ctx.canProfit && items.data && marginBands.total > 0 && (
          <ShareCard
            title="Mặt hàng bán lỗ hoặc lãi mỏng"
            note={`Vòng tròn chia doanh thu của hàng đã có giá nhập theo mức biên lợi nhuận, cho thấy bao nhiêu doanh thu đang nằm ở hàng bán lỗ hoặc lãi dưới ${pct(THIN_MARGIN, 0)}. Thanh bên phải là các mặt hàng lỗ nhiều nhất (từ 1 triệu doanh thu trở lên). Bấm vào một mức biên để xem các mặt hàng thuộc mức đó; bảng số có đủ mọi mặt hàng lỗ hoặc lãi mỏng.`}
            unit="Doanh thu"
            items={marginBands.bands.map((b): ShareItem => ({
              key: b.key,
              name: b.label,
              value: b.revenue,
              color: b.color,
              tip: tipHtml(b.label, [{ name: 'Số mặt hàng', value: full(b.items.length) }, { name: 'Doanh thu', value: money(b.revenue) }, { name: 'Lợi nhuận', value: money(b.profit) }]),
            }))}
            onPick={(item) => setDrill({ type: 'band', key: item.key })}
            barItems={itemRanks.thin.map((i): ShareItem => ({ key: i.itemId, name: i.name, value: i.profit!, tip: itemTip(i) }))}
            barsTitle={`${full(itemRanks.thin.length)} mặt hàng lỗ hoặc lãi dưới ${pct(THIN_MARGIN, 0)}, lỗ nhiều nhất ở trên`}
            diverging
            onPickBar={null}
            dim={items.isFetching}
            table={{
              head: ['Mặt hàng', 'Tổng bán', 'Tổng nhập', 'Lợi nhuận', 'Biên'],
              rows: itemRanks.thin.map((i) => [i.name, Math.round(i.revenue), Math.round(i.cost ?? 0), Math.round(i.profit!), pct(itemRanks.margin(i))]),
            }}
          />
        )}

        {categories.length > 0 && (
          <ShareCard
            title={`${metricName} theo nhóm hàng`}
            note="Mỗi nhóm hàng chiếm bao nhiêu phần trăm, kèm thanh xếp hạng các nhóm đứng đầu. Bấm vào một nhóm để xem các mặt hàng trong nhóm; bảng số có đủ mọi nhóm."
            unit={metricName}
            items={categories
              .filter((c) => (ctx.canProfit ? c.profit : c.revenue) > 0)
              .map((c): ShareItem => ({
                key: c.name,
                name: c.name,
                value: ctx.canProfit ? c.profit : c.revenue,
                tip: tipHtml(c.name, [{ name: 'Doanh thu', value: money(c.revenue) }, ...(ctx.canProfit ? [{ name: 'Giá nhập', value: money(c.cost) }, { name: 'Lợi nhuận', value: money(c.profit) }] : [])], ctx.canProfit ? `Biên lợi nhuận ${pct(c.costedRevenue > 0 ? c.profit / c.costedRevenue : null)}` : undefined),
              }))}
            onPick={(item) => setDrill({ type: 'category', name: item.key })}
            dim={items.isFetching}
            table={{
              head: ['Nhóm hàng', 'Doanh thu', ...(ctx.canProfit ? ['Giá nhập', 'Lợi nhuận', 'Biên'] : [])],
              rows: categories.map((c) => [c.name, Math.round(c.revenue), ...(ctx.canProfit ? [Math.round(c.cost), Math.round(c.profit), pct(c.costedRevenue > 0 ? c.profit / c.costedRevenue : null)] : [])]),
            }}
          />
        )}

        {channelRows.length > 0 && (
          <ShareCard
            title="Doanh thu theo kênh khách hàng"
            note="Mỗi kênh (nhóm khách hàng) chiếm bao nhiêu phần trăm doanh thu, kèm thanh xếp hạng các kênh đứng đầu. Bấm vào một kênh để xem khách hàng của kênh và họ mua những gì; bảng số có đủ mọi kênh."
            unit="Doanh thu"
            items={channelRows.map((c): ShareItem => ({
              key: c.key,
              name: c.label,
              value: c.revenue,
              tip: tipHtml(c.label, [{ name: 'Doanh thu', value: money(c.revenue) }, ...(ctx.canProfit && c.cost !== null ? [{ name: 'Giá nhập', value: money(c.cost) }] : []), ...(ctx.canProfit && c.profit !== null ? [{ name: 'Lợi nhuận', value: money(c.profit) }] : []), { name: 'Kỳ so sánh', value: money(c.prevRevenue) }, { name: 'Khách mua', value: full(c.customers) }, { name: 'Số đơn', value: full(c.orders) }]),
            }))}
            onPick={(item) => {
              const row = channelRows.find((c) => c.key === item.key);
              if (row) setDrill({ type: 'channel', row });
            }}
            dim={channels.isFetching}
            table={{
              head: ['Kênh', 'Doanh thu', ...(ctx.canProfit ? ['Giá nhập', 'Lợi nhuận'] : []), 'Kỳ so sánh', 'Khách mua', 'Số đơn'],
              rows: channelRows.map((c) => [c.label, Math.round(c.revenue), ...(ctx.canProfit ? [Math.round(c.cost ?? 0), Math.round(c.profit ?? 0)] : []), Math.round(c.prevRevenue), c.customers, c.orders]),
            }}
          />
        )}
      </div>
      <p className="fa-foot">
        Lợi nhuận = doanh thu (chưa thuế) − giá nhập; giá nhập = giá gốc − chiết khấu + thuế + phí vận chuyển của lô hàng đã xuất. Tổng giá nhập kỳ này {money(sumOf(cur.months, (m) => m.cogs))}.
        {f.uncosted > 0 && ` Doanh thu ${money(f.uncosted)} thuộc các dòng chưa xuất kho nên chưa có giá nhập, chưa được tính vào lợi nhuận.`}
      </p>

      {drill?.type === 'category' && (
        <CategoryItemsDrill name={drill.name} items={(items.data ?? []).filter((i) => (i.categoryName || NO_CATEGORY) === drill.name)} canProfit={ctx.canProfit} onClose={() => setDrill(null)} />
      )}
      {drill?.type === 'band' && (() => {
        const band = marginBands.bands.find((b) => b.key === drill.key);
        return band ? <CategoryItemsDrill name={band.label} title={`Mặt hàng: ${band.label}`} note="Các mặt hàng có biên lợi nhuận trong mức này, xếp theo lợi nhuận." items={[...band.items].sort((a, b) => a.profit! - b.profit!)} canProfit={ctx.canProfit} onClose={() => setDrill(null)} /> : null;
      })()}
      {drill?.type === 'channel' && <ChannelDrill params={ctx.params} channel={drill.row} canProfit={ctx.canProfit} onClose={() => setDrill(null)} />}
    </>
  );
}
