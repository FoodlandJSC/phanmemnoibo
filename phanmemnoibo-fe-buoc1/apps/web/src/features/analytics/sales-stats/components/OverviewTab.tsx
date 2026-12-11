import { useMemo } from 'react';
import { COMPARE_LABELS, type BreakdownRow, CustomerStat, ItemStat, SalesAnalyticsParams, SalesOverview } from '@foodland/shared';
import { HBars, TrendBars } from '@/shared/charts';
import { fmtNumber } from '@/shared/lib/format';
import { useCanSeeProfit } from '../hooks/useCanSeeProfit';
import { useBreakdown, useCustomerStats, useItemStats } from '../hooks/useSalesStats';
import { deltaOf, KpiCard } from './KpiCard';

const TOP = 5;
const money = (value: number) => fmtNumber(value);

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="analytics-panel">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

interface OverviewTabProps {
  params: SalesAnalyticsParams;
  overview: SalesOverview | undefined;
  /** Bấm ô khách mới, quay lại, mất thì sang tab Khách hàng đã lọc. */
  onOpenCustomers: (status: 'new' | 'lost') => void;
}

const TREND_UNIT = { day: 'ngày', week: 'tuần', month: 'tháng' } as const;

/** Tổng quan cả hệ thống: số liệu chính, xu hướng, mặt hàng, khách hàng, vùng miền, kênh. */
export function OverviewTab({ params, overview, onOpenCustomers }: OverviewTabProps) {
  const items = useItemStats(params);
  const customers = useCustomerStats(params);
  const regions = useBreakdown(params, 'region');
  const channels = useBreakdown(params, 'channel');
  const canSeeProfit = useCanSeeProfit();

  const topItems = useMemo(() => (items.data ?? []).slice(0, TOP).map((i: ItemStat) => ({ key: i.itemId, label: `${i.code} · ${i.name}`, value: i.quantity })), [items.data]);
  const topCustomers = useMemo(
    () => [...(customers.data ?? [])].sort((a: CustomerStat, b) => b.revenue - a.revenue).slice(0, TOP).map((c) => ({ key: c.customerId, label: c.name, value: c.revenue })),
    [customers.data],
  );
  const toBars = (rows: BreakdownRow[] | undefined) => (rows ?? []).filter((r) => r.revenue > 0).map((r) => ({ key: r.key, label: r.label, value: r.revenue }));

  if (!overview) return <div className="analytics-body" />;
  const { current, previous } = overview;
  const against = COMPARE_LABELS[params.compare ?? 'previous'].toLowerCase();
  const revenueDelta = deltaOf(current.revenue, previous.revenue, against);
  const average = current.orders ? Math.round(current.revenue / current.orders) : 0;
  const prevAverage = previous.orders ? Math.round(previous.revenue / previous.orders) : 0;
  const ordersDelta = deltaOf(current.orders, previous.orders, against);
  const customersDelta = deltaOf(current.customers, previous.customers, against);
  const averageDelta = deltaOf(average, prevAverage, against);
  const profitDelta = current.profit !== null && previous.profit !== null ? deltaOf(current.profit, previous.profit, against) : null;

  return (
    <div className="analytics-body">
      <div className="stock-cards">
        <KpiCard label="Doanh thu (chưa thuế)" value={fmtNumber(current.revenue)} note={revenueDelta?.text} tone={revenueDelta?.tone} />
        {canSeeProfit && (
          <KpiCard
            label="Lợi nhuận"
            value={current.profit === null ? '' : fmtNumber(current.profit)}
            note={current.profit === null ? 'Chưa có giá nhập' : (profitDelta?.text ?? 'Giá bán − giá nhập')}
            tone={profitDelta?.tone}
          />
        )}
        <KpiCard label="Số đơn" value={fmtNumber(current.orders)} note={ordersDelta?.text} tone={ordersDelta?.tone} />
        <KpiCard label="Số khách mua" value={fmtNumber(current.customers)} note={customersDelta?.text} tone={customersDelta?.tone} />
        <KpiCard label="Số loại hàng bán" value={fmtNumber(current.itemKinds)} note={`${COMPARE_LABELS[params.compare ?? 'previous']}: ${fmtNumber(previous.itemKinds)}`} />
        <KpiCard label="Giá trị trung bình mỗi đơn" value={fmtNumber(average)} note={averageDelta?.text} tone={averageDelta?.tone} />
      </div>
      <div className="stock-cards">
        <KpiCard label="Khách mới" value={overview.newCustomers} note="Mới thêm vào danh mục KH trong kỳ" onClick={() => onOpenCustomers('new')} />
        <KpiCard label="Khách mất" value={overview.inactiveCustomers} note={`Mất ${fmtNumber(overview.lostRevenue)} doanh thu của ${against}`} tone={overview.inactiveCustomers ? 'down' : undefined} onClick={() => onOpenCustomers('lost')} />
      </div>

      <Panel title={`Doanh thu theo ${TREND_UNIT[overview.trendUnit]}`}>
        <TrendBars points={overview.trend.map((t) => ({ key: t.key, label: t.label, value: t.revenue }))} format={money} />
      </Panel>

      <div className="analytics-columns">
        <Panel title="Mặt hàng bán chạy (theo số lượng)">
          <HBars bars={topItems} format={money} total={(items.data ?? []).reduce((sum, i) => sum + i.quantity, 0)} />
        </Panel>
        <Panel title="Khách mua nhiều tiền nhất">
          <HBars bars={topCustomers} format={money} total={current.revenue} />
        </Panel>
        <Panel title="Doanh thu theo vùng miền">
          <HBars bars={toBars(regions.data)} format={money} />
        </Panel>
        <Panel title="Doanh thu theo kênh khách hàng">
          <HBars bars={toBars(channels.data).slice(0, 8)} format={money} total={current.revenue} />
        </Panel>
      </div>
    </div>
  );
}
