import { useMemo, useState } from 'react';
import type { CustomerStat } from '@foodland/shared';
import { useBreakdown, useCustomerStats, useItemStats, useSalesMatrix, useSalesOverview } from '@/features/analytics/sales-stats';
import { ChartCard, EChart, SERIES, StatTile, compact, full, tipHtml } from '@/shared/charts/ec';
import { HeatTable, OTHER_KEY, type HeatAxis } from '../components/HeatTable';
import { CategoryItemsDrill, CustomerItemsDrill, CustomerListDrill, ScopeDrill } from '../components/SalesDrills';
import { ShareCard } from '../components/ShareCard';
import { deltaTile, money, pct, type FinanceCtx } from '../lib/common';
import { pairedBars } from '../lib/options';
import { baseOption, categoryAxis, tooltipBox, valueAxis, INK, type ChartOption } from '@/shared/charts/ec';

const BUCKETS: { label: string; min: number; max: number }[] = [
  { label: '1 lần', min: 1, max: 1 },
  { label: '2–3 lần', min: 2, max: 3 },
  { label: '4–6 lần', min: 4, max: 6 },
  { label: '7–12 lần', min: 7, max: 12 },
  { label: '13 lần trở lên', min: 13, max: Infinity },
];

/** Khách hàng, vùng miền và nhóm hàng tiêu thụ, số lần mua. */
type Drill =
  | { type: 'customer'; customer: CustomerStat }
  | { type: 'region'; label: string }
  | { type: 'bucket'; index: number }
  | { type: 'row'; row: HeatAxis }
  | { type: 'col'; col: HeatAxis }
  | { type: 'cell'; row: HeatAxis; col: HeatAxis }
  | null;

export function CustomersTab({ ctx }: { ctx: FinanceCtx }) {
  const [by, setBy] = useState<'region' | 'channel'>('region');
  const [drill, setDrill] = useState<Drill>(null);
  const overview = useSalesOverview(ctx.params);
  const regions = useBreakdown(ctx.params, 'region');
  const matrix = useSalesMatrix(ctx.params, by);
  const customers = useCustomerStats(ctx.params);
  const items = useItemStats(ctx.params);

  const frequency = useMemo(() => {
    const buying = (customers.data ?? []).filter((c) => c.orders > 0);
    const totalRevenue = buying.reduce((sum, c) => sum + c.revenue, 0);
    const rows = BUCKETS.map((b) => {
      const list = buying.filter((c) => c.orders >= b.min && c.orders <= b.max);
      return { label: b.label, customers: list.length, revenue: list.reduce((sum, c) => sum + c.revenue, 0) };
    });
    const avg = buying.length > 0 ? buying.reduce((sum, c) => sum + c.orders, 0) / buying.length : null;
    return { rows, buyers: buying.length, totalRevenue, avg };
  }, [customers.data]);

  const topCustomers = useMemo(() => [...(customers.data ?? [])].filter((c) => c.revenue > 0).sort((a, b) => b.revenue - a.revenue), [customers.data]);

  /** Phạm vi lọc của một dòng bảng nhiệt: một vùng miền hoặc một kênh khách hàng. */
  const scopeOf = (row: HeatAxis) => (by === 'region' ? { region: row.key } : { groupCodeExact: row.key });
  const rowTitle = (row: HeatAxis) => `${by === 'region' ? 'Vùng miền' : 'Kênh'} ${row.label}`;
  const heat = matrix.data;
  const colLabels = useMemo(() => new Set((heat?.cols ?? []).filter((c) => c.key !== OTHER_KEY).map((c) => c.label)), [heat]);
  /** Mặt hàng của một cột nhóm hàng; cột "Khác" là mọi nhóm không có cột riêng. */
  const itemsOfCol = (col: HeatAxis) =>
    (items.data ?? []).filter((i) => {
      const name = i.categoryName || 'Chưa phân nhóm hàng';
      return col.key === OTHER_KEY ? !colLabels.has(name) : name === col.label;
    });

  const o = overview.data;
  if (!o) return <div className="fa-loading">Đang tính số liệu...</div>;
  const regionRows = (regions.data ?? []).filter((r) => r.revenue > 0 || r.prevRevenue > 0).slice(0, 12);
  const perCustomer = o.current.customers > 0 ? o.current.revenue / o.current.customers : null;
  const prevPerCustomer = o.previous.customers > 0 ? o.previous.revenue / o.previous.customers : null;
  const frequencyOption: ChartOption = {
    ...baseOption({ left: 8, right: 16, top: 28, bottom: 8 }),
    tooltip: {
      ...(tooltipBox('axis') as object),
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,140,130,0.08)' } },
      formatter: (params: unknown) => {
        const i = (params as { dataIndex: number }[])[0]?.dataIndex ?? 0;
        const r = frequency.rows[i]!;
        return tipHtml(r.label, [{ name: 'Số khách', value: full(r.customers) }, { name: 'Doanh thu', value: money(r.revenue) }]);
      },
    } as ChartOption['tooltip'],
    xAxis: categoryAxis(frequency.rows.map((r) => r.label)),
    yAxis: valueAxis((v) => `${(v * 100).toLocaleString('vi-VN', { maximumFractionDigits: 0 })}%`),
    series: [
      { name: 'Tỷ trọng số khách', type: 'bar', barMaxWidth: 24, barGap: '12%', data: frequency.rows.map((r) => (frequency.buyers > 0 ? r.customers / frequency.buyers : 0)), itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] }, label: { show: true, position: 'top', color: INK.primary, fontSize: 12, formatter: (p: { value?: unknown }) => pct(Number(p.value), 0) } },
      { name: 'Tỷ trọng doanh thu', type: 'bar', barMaxWidth: 24, data: frequency.rows.map((r) => (frequency.totalRevenue > 0 ? r.revenue / frequency.totalRevenue : 0)), itemStyle: { color: SERIES[1], borderRadius: [4, 4, 0, 0] }, label: { show: true, position: 'top', color: INK.primary, fontSize: 12, formatter: (p: { value?: unknown }) => pct(Number(p.value), 0) } },
    ],
  } as ChartOption;

  return (
    <>
      <div className="fa-tiles">
        <StatTile label="Khách hàng có mua" value={full(o.current.customers)} delta={deltaTile(o.current.customers, o.previous.customers)} note={`Kỳ trước ${full(o.previous.customers)}`} />
        <StatTile label="Khách hàng mới" value={full(o.newCustomers)} note="Thêm vào phần mềm trong kỳ" />
        <StatTile label="Khách không mua lại" value={full(o.inactiveCustomers)} delta={null} note={`Kỳ trước mua ${compact(o.lostRevenue)} đ, kỳ này chưa mua`} />
        <StatTile label="Số lần mua trung bình" value={frequency.avg === null ? '—' : `${frequency.avg.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} đơn`} note="Số đơn trong kỳ của mỗi khách có mua" />
        <StatTile label="Doanh thu mỗi khách" value={perCustomer === null ? '—' : money(perCustomer)} delta={perCustomer !== null && prevPerCustomer !== null ? deltaTile(perCustomer, prevPerCustomer) : null} />
      </div>
      <div className="fa-seg" role="group" aria-label="Cách chia khách hàng">
        <span>Bản đồ nhiệt chia khách hàng theo</span>
        <button type="button" className={by === 'region' ? 'on' : ''} onClick={() => setBy('region')}>
          Vùng miền
        </button>
        <button type="button" className={by === 'channel' ? 'on' : ''} onClick={() => setBy('channel')}>
          Kênh khách hàng
        </button>
      </div>
      <div className="fa-grid">
        {regionRows.length > 0 && (
          <ChartCard
            title="Doanh thu theo vùng miền"
            note="Cột xanh là kỳ đang xem, cột xám là kỳ so sánh. Bấm vào một vùng để xem khách hàng của vùng và họ mua những mặt hàng gì."
            legend={[{ label: 'Kỳ này', color: SERIES[0] }, { label: 'Kỳ so sánh', color: '#bcc2c9' }]}
            table={{ head: ['Vùng miền', 'Doanh thu', 'Kỳ so sánh', 'Khách mua', 'Số đơn'], rows: regionRows.map((r) => [r.label, Math.round(r.revenue), Math.round(r.prevRevenue), r.customers, r.orders]) }}
          >
            <EChart ariaLabel="Doanh thu theo vùng miền" dim={regions.isFetching} onSelect={({ dataIndex }) => regionRows[dataIndex] && setDrill({ type: 'region', label: regionRows[dataIndex]!.label })} option={pairedBars({ categories: regionRows.map((r) => r.label), current: regionRows.map((r) => r.revenue), previous: regionRows.map((r) => r.prevRevenue), currentName: 'Kỳ này', previousName: 'Kỳ so sánh' })} />
          </ChartCard>
        )}
        <ChartCard
          title="Số lần mua của khách"
          note="Mỗi nhóm lần mua chiếm bao nhiêu phần trăm số khách và bao nhiêu phần trăm doanh thu. Bấm vào một nhóm để xem là những khách nào, bấm tiếp vào khách để xem khách đó mua gì."
          legend={[{ label: 'Tỷ trọng số khách', color: SERIES[0] }, { label: 'Tỷ trọng doanh thu', color: SERIES[1] }]}
          table={{ head: ['Số lần mua', 'Số khách', 'Doanh thu'], rows: frequency.rows.map((r) => [r.label, r.customers, Math.round(r.revenue)]) }}
        >
          <EChart ariaLabel="Số lần mua của khách" dim={customers.isFetching} onSelect={({ dataIndex }) => setDrill({ type: 'bucket', index: dataIndex })} option={frequencyOption} />
        </ChartCard>
        {heat && heat.cells.length > 0 && (
          <ChartCard
            wide
            title={by === 'region' ? 'Vùng miền tiêu thụ nhóm hàng nào' : 'Kênh khách hàng tiêu thụ nhóm hàng nào'}
            note={`Dòng là ${by === 'region' ? 'vùng miền' : 'kênh khách hàng'}, cột là nhóm hàng; ô càng đậm thì doanh thu càng lớn, kèm phần trăm trên tổng của dòng. Bấm vào một ô để xem khách và mặt hàng của nhóm hàng đó trong ${by === 'region' ? 'vùng' : 'kênh'}, bấm tên cột để xem các mặt hàng của nhóm hàng, bấm tên dòng để xem khách hàng.`}
            table={{
              head: [by === 'region' ? 'Vùng miền' : 'Kênh', 'Nhóm hàng', 'Doanh thu', 'Số lượng', 'Khách mua', 'Số đơn'],
              rows: [...heat.cells]
                .sort((a, b) => b.revenue - a.revenue)
                .map((c) => [heat.rows.find((r) => r.key === c.row)?.label ?? c.row, heat.cols.find((x) => x.key === c.col)?.label ?? c.col, Math.round(c.revenue), Math.round(c.quantity), c.customers, c.orders]),
            }}
          >
            <HeatTable
              rows={heat.rows}
              cols={heat.cols}
              cells={heat.cells}
              onCell={(row, col) => setDrill({ type: 'cell', row, col })}
              onRow={(row) => setDrill({ type: 'row', row })}
              onCol={(col) => setDrill({ type: 'col', col })}
            />
          </ChartCard>
        )}
        {topCustomers.length > 0 && (
          <ShareCard
            title="Khách hàng theo doanh thu"
            note="Vòng tròn cho thấy 7 khách lớn nhất và phần còn lại chiếm bao nhiêu doanh thu, thanh bên phải là các khách đứng đầu; bảng số có đủ mọi khách. Bấm vào một khách để xem khách đó mua những mặt hàng nào."
            unit="Doanh thu"
            dim={customers.isFetching}
            items={topCustomers.map((c) => ({
              key: c.customerId,
              name: c.name,
              value: c.revenue,
              tip: tipHtml(c.name, [{ name: 'Doanh thu', value: money(c.revenue) }, { name: 'Kỳ so sánh', value: money(c.prevRevenue) }, { name: 'Số đơn', value: full(c.orders) }, { name: 'Vùng miền', value: c.region || '—' }, { name: 'Nhân viên phụ trách', value: c.salesPersonName || '—' }], c.code),
            }))}
            onPick={(item) => {
              const customer = topCustomers.find((c) => c.customerId === item.key);
              if (customer) setDrill({ type: 'customer', customer });
            }}
            table={{
              head: ['Khách hàng', 'Vùng miền', 'Số đơn', 'Doanh thu', ...(ctx.canProfit ? ['Giá nhập', 'Lợi nhuận', 'Biên lợi nhuận'] : [])],
              rows: topCustomers.map((c) => [
                c.name,
                c.region || '—',
                c.orders,
                Math.round(c.revenue),
                ...(ctx.canProfit ? [c.cost === null ? '—' : Math.round(c.cost), c.profit === null ? '—' : Math.round(c.profit), c.profit !== null && (c.cost ?? 0) + c.profit > 0 ? pct(c.profit / ((c.cost ?? 0) + c.profit)) : '—'] : []),
              ]),
            }}
          />
        )}
      </div>
      {drill?.type === 'customer' && <CustomerItemsDrill params={ctx.params} customer={drill.customer} canProfit={ctx.canProfit} onClose={() => setDrill(null)} />}
      {drill?.type === 'region' && (
        <ScopeDrill key={`region:${drill.label}`} params={ctx.params} scope={{ region: drill.label }} title={`Vùng miền ${drill.label}`} note="Khách hàng của vùng có mua trong kỳ. Bấm vào một khách để xem khách đó mua những gì, hoặc chuyển sang tab Mặt hàng để xem cả vùng mua những gì." canProfit={ctx.canProfit} onClose={() => setDrill(null)} />
      )}
      {drill?.type === 'bucket' && (
        <CustomerListDrill
          params={ctx.params}
          title={`Khách ${BUCKETS[drill.index]!.label.toLowerCase()} trong kỳ`}
          note="Những khách có số đơn trong kỳ thuộc nhóm này, xếp theo doanh thu. Bấm vào một khách để xem khách đó mua những gì."
          customers={(customers.data ?? []).filter((c) => c.orders >= BUCKETS[drill.index]!.min && c.orders <= BUCKETS[drill.index]!.max)}
          canProfit={ctx.canProfit}
          onClose={() => setDrill(null)}
        />
      )}
      {drill?.type === 'row' && <ScopeDrill key={`row:${drill.row.key}`} params={ctx.params} scope={scopeOf(drill.row)} title={rowTitle(drill.row)} canProfit={ctx.canProfit} onClose={() => setDrill(null)} />}
      {drill?.type === 'col' && (
        <CategoryItemsDrill
          name={drill.col.label}
          title={`Nhóm hàng ${drill.col.label}`}
          note={drill.col.key === OTHER_KEY ? 'Các mặt hàng thuộc những nhóm hàng nhỏ hơn đã gộp vào cột Khác, xếp theo lợi nhuận hoặc doanh thu.' : undefined}
          items={itemsOfCol(drill.col)}
          canProfit={ctx.canProfit}
          onClose={() => setDrill(null)}
        />
      )}
      {drill?.type === 'cell' && (
        <ScopeDrill
          key={`cell:${drill.row.key}:${drill.col.key}`}
          params={ctx.params}
          scope={{ ...scopeOf(drill.row), categoryCode: drill.col.key }}
          title={`${rowTitle(drill.row)}, nhóm hàng ${drill.col.label}`}
          note="Khách của vùng (hoặc kênh) đã mua nhóm hàng này trong kỳ, doanh thu chỉ tính riêng nhóm hàng. Bấm vào một khách để xem khách đó mua những mặt hàng nào."
          itemFilter={(i) => (i.categoryName || 'Chưa phân nhóm hàng') === drill.col.label}
          canProfit={ctx.canProfit}
          onClose={() => setDrill(null)}
        />
      )}
    </>
  );
}
