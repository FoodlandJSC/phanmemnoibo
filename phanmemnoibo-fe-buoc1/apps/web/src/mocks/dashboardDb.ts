import {
  daysBetween,
  debtAging,
  isOverdue,
  type AgingKey,
  type Dashboard,
  type DashboardMonth,
  type DashboardParams,
  type DebtKind,
  type DebtSummary,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { cashDb } from './cashDb';
import { clone, delay } from './delay';
import { debtsDb } from './debtsDb';
import { salesAnalyticsDb } from './salesAnalyticsDb';
import { stockDb } from './stockDb';

/** Mô phỏng truy vấn tổng hợp của backend cho Bàn làm việc: chỉ gọi lại các truy vấn đã có. */
const TOP = 5;
const TOP_ITEMS = 10;

async function debtSummary(kind: DebtKind, asOf: string): Promise<DebtSummary> {
  const rows = await debtsDb.list(kind, asOf);
  const aging: Record<AgingKey, number> = { noDue: 0, notDue: 0, d30: 0, d60: 0, over60: 0 };
  let prepaid = 0;
  const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
  const overdueOf = rows.map((row) => {
    const { noDue, before, overdue } = debtAging(row.docs, asOf);
    aging.noDue += noDue;
    aging.notDue += sum(before);
    aging.d30 += overdue[0]!;
    aging.d60 += overdue[1]!;
    aging.over60 += sum(overdue.slice(2));
    prepaid += sum(row.docs.map((d) => d.other));
    const days = Math.max(0, ...row.docs.filter((d) => d.outstanding > 0 && isOverdue(d, asOf)).map((d) => daysBetween(d.dueDate!, asOf)));
    return { partnerId: row.partnerId, code: row.code, name: row.name, overdue: sum(overdue), days };
  });
  const overdue = aging.d30 + aging.d60 + aging.over60;
  return {
    // Cộng như cột "theo HĐ" của trang Công nợ để hai nơi ra cùng số.
    total: sum(rows.map((r) => r.invoiceOutstanding)),
    overdue,
    prepaid,
    aging,
    topOverdue: overdueOf.filter((r) => r.overdue > 0).sort((a, b) => b.overdue - a.overdue).slice(0, TOP),
  };
}

export const dashboardDb = {
  async get({ from, to }: DashboardParams): Promise<Dashboard> {
    await delay(60);
    const today = dayjs().format(ISO_DATE);
    const asOf = to < today ? to : today;
    // Kỳ chưa tới ngày nào thì chỉ tính đến hôm nay, để so với đúng số ngày của kỳ trước.
    const until = asOf < from ? to : asOf;
    const [overview, items, monthly, flows, cash, bank, receivable, payable, stock] = await Promise.all([
      salesAnalyticsDb.overview({ from, to: until }),
      salesAnalyticsDb.items({ from, to: until }),
      salesAnalyticsDb.monthly({ from, to: until }),
      cashDb.flows(from, until),
      cashDb.balance('cash', asOf),
      cashDb.balance('bank', asOf),
      debtSummary('receivable', asOf),
      debtSummary('payable', asOf),
      stockDb.overview([], from, until),
    ]);

    const months = new Map<string, DashboardMonth>();
    for (let m = dayjs(from).startOf('month'); !m.isAfter(dayjs(until)); m = m.add(1, 'month')) {
      const key = m.format('YYYY-MM');
      months.set(key, { key, revenue: 0, uncosted: 0, cogs: 0, receipts: 0, payments: 0 });
    }
    for (const row of monthly) {
      const month = months.get(row.month);
      if (month) Object.assign(month, { revenue: row.revenue, uncosted: row.uncosted, cogs: row.cogs });
    }
    for (const flow of flows) {
      const month = months.get(flow.date.slice(0, 7));
      if (!month) continue;
      if (flow.kind === 'receipt') month.receipts += flow.amount;
      else month.payments += flow.amount;
    }

    const count = (warning: (typeof stock)[number]['warnings'][number]) => stock.filter((r) => r.warnings.includes(warning)).length;
    const total = (of: (m: DashboardMonth) => number) => [...months.values()].reduce((sum, m) => sum + of(m), 0);

    return clone({
      asOf,
      revenue: overview.current.revenue,
      prevRevenue: overview.previous.revenue,
      cogs: total((m) => m.cogs),
      uncostedRevenue: total((m) => m.uncosted),
      cash,
      bank,
      months: [...months.values()],
      receivable,
      payable,
      topItems: [...items]
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, TOP_ITEMS)
        .filter((i) => i.revenue > 0)
        .map((i) => ({ itemId: i.itemId, name: i.name, revenue: i.revenue })),
      stock: {
        value: stock.reduce((sum, r) => sum + r.value, 0),
        out: count('out'),
        negative: count('negative'),
        belowMin: count('belowMin'),
      },
    });
  },
};
