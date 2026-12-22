import type { CustomerStat, ItemStat, StockRow } from '@foodland/shared';
import { full } from '@/shared/charts/ec';
import { fmtDate } from '@/shared/lib/format';
import type { DrillColumn } from '../components/DrillModal';
import { pct } from './common';

const dash = (value: number | null) => (value === null ? '—' : full(value));
/** Sắp xếp theo số; ô trống (null) xếp như nhỏ nhất. */
const num = <T,>(of: (row: T) => number | null) => (a: T, b: T) => (of(a) ?? -Infinity) - (of(b) ?? -Infinity);
/** Biên lợi nhuận = lợi nhuận / doanh thu của phần đã có giá nhập. */
const marginOf = (profit: number | null, costedRevenue: number) => (profit !== null && costedRevenue > 0 ? profit / costedRevenue : null);
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'vi');

const nameCell = (name: string, code: string) => (
  <>
    <div>{name}</div>
    <small className="fa-sub">{code}</small>
  </>
);

/** Mặt hàng đã bán: số lượng, giá bán, giá nhập, tổng bán, tổng nhập, lợi nhuận (cột giá nhập và lợi nhuận chỉ hiện cho người được xem). */
export function itemColumns(canProfit: boolean): DrillColumn<ItemStat>[] {
  const base: DrillColumn<ItemStat>[] = [
    { key: 'name', title: 'Mặt hàng', render: (r) => nameCell(r.name, r.code), sort: byName },
    { key: 'qty', title: 'Số lượng', num: true, render: (r) => `${full(r.quantity)} ${r.unit}`, sort: (a, b) => a.quantity - b.quantity },
    { key: 'price', title: 'Giá bán TB', num: true, render: (r) => dash(r.avgPrice), sort: num((r) => r.avgPrice) },
  ];
  const cost: DrillColumn<ItemStat>[] = canProfit ? [{ key: 'avgCost', title: 'Giá nhập TB', num: true, render: (r) => dash(r.avgCost), sort: num((r) => r.avgCost) }] : [];
  const sales: DrillColumn<ItemStat>[] = [{ key: 'revenue', title: 'Tổng bán', num: true, render: (r) => full(r.revenue), sort: (a, b) => a.revenue - b.revenue }];
  const profit: DrillColumn<ItemStat>[] = canProfit
    ? [
        { key: 'cost', title: 'Tổng nhập', num: true, render: (r) => dash(r.cost), sort: num((r) => r.cost) },
        { key: 'profit', title: 'Lợi nhuận', num: true, render: (r) => dash(r.profit), sort: num((r) => r.profit) },
        { key: 'margin', title: 'Biên lợi nhuận', num: true, render: (r) => pct(marginOf(r.profit, r.revenue - r.uncostedRevenue)), sort: num((r) => marginOf(r.profit, r.revenue - r.uncostedRevenue)) },
      ]
    : [];
  return [...base, ...cost, ...sales, ...profit];
}

/** Một mặt hàng với chỉ tiêu đang xem (doanh thu hoặc lợi nhuận) ở kỳ này và kỳ so sánh. */
export interface GrowthRow {
  id: string;
  name: string;
  code: string;
  cur: number;
  prev: number;
}

export function growthColumns(metricName: string): DrillColumn<GrowthRow>[] {
  return [
    { key: 'name', title: 'Mặt hàng', render: (r) => nameCell(r.name, r.code), sort: byName },
    { key: 'cur', title: `${metricName} kỳ này`, num: true, render: (r) => full(r.cur), sort: (a, b) => a.cur - b.cur },
    { key: 'prev', title: `${metricName} kỳ so sánh`, num: true, render: (r) => full(r.prev), sort: (a, b) => a.prev - b.prev },
    {
      key: 'delta',
      title: 'Tăng, giảm',
      num: true,
      render: (r) => (
        <b className={r.cur - r.prev >= 0 ? 'fa-up' : 'fa-down'}>
          {r.cur - r.prev > 0 ? '+' : ''}
          {full(r.cur - r.prev)}
        </b>
      ),
      sort: (a, b) => a.cur - a.prev - (b.cur - b.prev),
    },
    { key: 'pct', title: '%', num: true, render: (r) => (r.prev === 0 ? '—' : pct((r.cur - r.prev) / Math.abs(r.prev))), sort: num((r) => (r.prev === 0 ? null : (r.cur - r.prev) / Math.abs(r.prev))) },
  ];
}

export function customerColumns(canProfit: boolean): DrillColumn<CustomerStat>[] {
  const margin = (r: CustomerStat) => marginOf(r.profit, (r.cost ?? 0) + (r.profit ?? 0));
  return [
    { key: 'name', title: 'Khách hàng', render: (r) => nameCell(r.name, r.code), sort: byName },
    { key: 'region', title: 'Vùng miền', render: (r) => r.region || '—', sort: (a, b) => a.region.localeCompare(b.region, 'vi') },
    { key: 'orders', title: 'Số đơn', num: true, render: (r) => full(r.orders), sort: (a, b) => a.orders - b.orders },
    { key: 'revenue', title: 'Doanh thu', num: true, render: (r) => full(r.revenue), sort: (a, b) => a.revenue - b.revenue },
    ...(canProfit
      ? [
          { key: 'cost', title: 'Giá nhập', num: true, render: (r: CustomerStat) => dash(r.cost), sort: num((r: CustomerStat) => r.cost) },
          { key: 'profit', title: 'Lợi nhuận', num: true, render: (r: CustomerStat) => dash(r.profit), sort: num((r: CustomerStat) => r.profit) },
          { key: 'margin', title: 'Biên lợi nhuận', num: true, render: (r: CustomerStat) => pct(margin(r)), sort: num(margin) },
        ]
      : []),
    { key: 'prev', title: 'Doanh thu kỳ so sánh', num: true, render: (r) => full(r.prevRevenue), sort: (a, b) => a.prevRevenue - b.prevRevenue },
    { key: 'last', title: 'Mua gần nhất', render: (r) => (r.lastDate ? fmtDate(r.lastDate) : '—'), sort: (a, b) => a.lastDate.localeCompare(b.lastDate) },
  ];
}

export const stockColumns: DrillColumn<StockRow>[] = [
  { key: 'name', title: 'Mặt hàng', render: (r) => nameCell(r.name, r.code), sort: byName },
  { key: 'qty', title: 'Tồn', num: true, render: (r) => `${full(r.quantity)} ${r.unit}`, sort: (a, b) => a.quantity - b.quantity },
  { key: 'value', title: 'Giá trị tồn', num: true, render: (r) => full(r.value), sort: (a, b) => a.value - b.value },
  { key: 'expiry', title: 'Hạn gần nhất', render: (r) => (r.nearestExpiry ? fmtDate(r.nearestExpiry) : '—'), sort: (a, b) => (a.nearestExpiry ?? '9999').localeCompare(b.nearestExpiry ?? '9999') },
];
