import { useMemo } from 'react';
import { useDashboard } from '@/features/analytics/dashboard';
import { ChartCard, EChart, SERIES, StatTile, compact } from '@/shared/charts/ec';
import { deltaTile, monthLabels, monthTitle, money, sumOf, type FinanceCtx } from '../lib/common';
import { timeSeries } from '../lib/options';

/** Tiền thu, tiền chi, dòng tiền ròng và số dư quỹ, ngân hàng. */
export function CashTab({ ctx }: { ctx: FinanceCtx }) {
  const current = useDashboard(ctx.dash);
  const previous = useDashboard(ctx.prevDash);
  const cur = current.data;
  const prev = previous.data;
  const busy = current.isFetching || previous.isFetching;

  const data = useMemo(() => {
    if (!cur || !prev) return null;
    const receipts = sumOf(cur.months, (m) => m.receipts);
    const payments = sumOf(cur.months, (m) => m.payments);
    const prevReceipts = sumOf(prev.months, (m) => m.receipts);
    const prevPayments = sumOf(prev.months, (m) => m.payments);
    const net = cur.months.map((m) => m.receipts - m.payments);
    let running = 0;
    const cumulative = net.map((n) => (running += n));
    return { receipts, payments, prevReceipts, prevPayments, net, cumulative, labels: monthLabels(cur.months), titles: cur.months.map((m) => monthTitle(m.key)) };
  }, [cur, prev]);

  if (!cur || !prev || !data) return <div className="fa-loading">Đang tính số liệu...</div>;
  const netTotal = data.receipts - data.payments;
  const prevNet = data.prevReceipts - data.prevPayments;

  return (
    <>
      <div className="fa-tiles">
        <StatTile label="Tiền thu" value={money(data.receipts)} delta={deltaTile(data.receipts, data.prevReceipts)} note={`Kỳ trước ${compact(data.prevReceipts)}`} trend={cur.months.map((m) => m.receipts)} />
        <StatTile label="Tiền chi" value={money(data.payments)} delta={deltaTile(data.payments, data.prevPayments, null)} note={`Kỳ trước ${compact(data.prevPayments)}`} trend={cur.months.map((m) => m.payments)} />
        <StatTile label="Dòng tiền ròng" value={money(netTotal)} delta={deltaTile(netTotal, prevNet)} note="Thu trừ chi trong kỳ" trend={data.net} />
        <StatTile label="Tiền mặt" value={money(cur.cash)} note="Số dư quỹ đến cuối kỳ" />
        <StatTile label="Tiền gửi ngân hàng" value={money(cur.bank)} note="Số dư đến cuối kỳ" />
      </div>
      <div className="fa-grid">
        <ChartCard
          wide
          title="Thu và chi theo tháng"
          note="Đường là dòng tiền ròng (thu trừ chi): trên 0 là tháng thu nhiều hơn chi."
          legend={[{ label: 'Tiền thu', color: SERIES[0] }, { label: 'Tiền chi', color: SERIES[1] }, { label: 'Dòng tiền ròng', color: SERIES[2], kind: 'line' }]}
          table={{ head: ['Tháng', 'Tiền thu', 'Tiền chi', 'Dòng tiền ròng'], rows: cur.months.map((m, i) => [data.labels[i]!, Math.round(m.receipts), Math.round(m.payments), Math.round(data.net[i]!)]) }}
        >
          <EChart
            ariaLabel="Tiền thu, tiền chi và dòng tiền ròng theo tháng"
            height={300}
            dim={busy}
            option={timeSeries({
              labels: data.labels,
              titles: data.titles,
              series: [
                { name: 'Tiền thu', color: SERIES[0], type: 'bar', data: cur.months.map((m) => m.receipts) },
                { name: 'Tiền chi', color: SERIES[1], type: 'bar', data: cur.months.map((m) => m.payments) },
                { name: 'Dòng tiền ròng', color: SERIES[2], type: 'line', data: data.net },
              ],
              reference: { name: 'Mốc 0', value: 0 },
            })}
          />
        </ChartCard>
        <ChartCard
          title="Dòng tiền ròng cộng dồn"
          note="Tổng thu trừ chi tính dồn từ đầu kỳ: đường đi lên là tiền đang tích lũy, đi xuống là đang cạn."
          table={{ head: ['Tháng', 'Cộng dồn'], rows: data.labels.map((l, i) => [l, Math.round(data.cumulative[i]!)]) }}
        >
          <EChart
            ariaLabel="Dòng tiền ròng cộng dồn theo tháng"
            dim={busy}
            option={timeSeries({
              labels: data.labels,
              titles: data.titles,
              series: [{ name: 'Cộng dồn', color: SERIES[0], type: 'line', data: data.cumulative }],
              reference: { name: 'Mốc 0', value: 0 },
            })}
          />
        </ChartCard>
      </div>
      <p className="fa-foot">Tiền thu, chi lấy từ phiếu thu, phiếu chi và chứng từ ngân hàng đã ghi sổ; chưa gồm chuyển tiền nội bộ giữa quỹ và ngân hàng.</p>
    </>
  );
}
