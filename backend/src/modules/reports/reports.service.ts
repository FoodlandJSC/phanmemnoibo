import { Injectable } from '@nestjs/common';
import type { z } from 'zod';
import { comparisonRange, levelOf, type Dashboard, type DebtSummary, type FunctionKey, type ReportParams } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, forbidden } from '@/common/errors';
import { dashboardDb } from './engine/dashboardDb';
import { reportOptionsDb } from './engine/reportOptionsDb';
import { salesAnalyticsDb } from './engine/salesAnalyticsDb';
import { snapshot } from './engine/source';
import { canSeeAnyReport, canSeeReport, isReportId } from './reports.access';
import { runReport } from './reports.dispatch';
import { ReportsLoader, type SalesWindow } from './reports.loader';
import type { periodSchema, reportRunSchema, statsBodySchema } from './reports.schemas';

export type StatsMethod = 'overview' | 'items' | 'customers' | 'breakdown' | 'matrix' | 'staff' | 'detail';

const emptyDebt = (): DebtSummary => ({ total: 0, overdue: 0, prepaid: 0, aging: { noDue: 0, notDue: 0, d30: 0, d60: 0, over60: 0 }, topOverdue: [] });

@Injectable()
export class ReportsService {
  constructor(private readonly loader: ReportsLoader) {}

  /**
   * Nạp dữ liệu rồi chạy công thức trong ngữ cảnh đó. `sales` và `dashboard` là bản nạp nhẹ, chỉ có số liệu bán hàng
   * (thêm quỹ, công nợ, tồn kho cho `dashboard`) trong khoảng ngày cần dùng.
   */
  private async compute<T>(actor: Actor, formula: () => Promise<T> | T, scope: 'all' | { kind: 'sales' | 'dashboard'; window: SalesWindow } = 'all'): Promise<T> {
    const loaded = await (scope === 'all' ? this.loader.load(actor) : scope.kind === 'sales' ? this.loader.loadSales(actor, scope.window) : this.loader.loadDashboard(actor, scope.window));
    return snapshot.run(loaded, async () => formula());
  }

  /** Kỳ xem cùng kỳ so sánh (kỳ liền trước hoặc cùng kỳ năm trước): các chứng từ nằm ngoài hai kỳ này thống kê không cần. */
  private windowOf(from: string, to: string, compare?: Parameters<typeof comparisonRange>[2]): SalesWindow {
    const [prevFrom, prevTo] = comparisonRange(from, to, compare);
    return { from: prevFrom < from ? prevFrom : from, to: prevTo > to ? prevTo : to, lastTo: to };
  }

  private assertAny(actor: Actor, functions: FunctionKey[]) {
    if (functions.every((fn) => levelOf(actor.role, fn) === 'none')) throw forbidden();
  }

  run({ id, params }: z.infer<typeof reportRunSchema>, actor: Actor) {
    if (!isReportId(id)) throw badRequest('Không có báo cáo này.');
    if (!canSeeReport(actor.role, id)) throw forbidden();
    return this.compute(actor, () => runReport(id, params as unknown as ReportParams));
  }

  options(actor: Actor) {
    if (!canSeeAnyReport(actor.role)) throw forbidden();
    return this.compute(actor, () => reportOptionsDb.options());
  }

  stats(method: StatsMethod, { params, by, includeAssigned }: z.infer<typeof statsBodySchema>, actor: Actor) {
    this.assertAny(actor, method === 'staff' ? ['staffAnalytics'] : ['salesAnalytics', 'staffAnalytics']);
    return this.compute<unknown>(actor, () => {
      if (method === 'overview') return salesAnalyticsDb.overview(params);
      if (method === 'items') return salesAnalyticsDb.items(params);
      if (method === 'customers') return salesAnalyticsDb.customers(params);
      if (method === 'breakdown') return salesAnalyticsDb.breakdown(params, by ?? 'region');
      if (method === 'matrix') return salesAnalyticsDb.matrix(params, by ?? 'region');
      if (method === 'staff') return salesAnalyticsDb.staff(params);
      return salesAnalyticsDb.detail(params, includeAssigned ?? false);
    }, { kind: 'sales', window: this.windowOf(params.from, params.to, params.compare) });
  }

  async orderLines(voucherId: string, actor: Actor) {
    this.assertAny(actor, ['salesAnalytics', 'staffAnalytics']);
    const day = await this.loader.voucherDay(voucherId);
    if (!day) return [];
    return this.compute(actor, () => salesAnalyticsDb.orderLines(voucherId), { kind: 'sales', window: { from: day, to: day, lastTo: day } });
  }

  customerHistory(customerId: string, { from, to }: z.infer<typeof periodSchema>, actor: Actor) {
    this.assertAny(actor, ['salesAnalytics', 'staffAnalytics']);
    return this.compute(actor, () => salesAnalyticsDb.customerHistory(customerId, from, to), { kind: 'sales', window: { from, to, lastTo: to } });
  }

  /** Bàn làm việc: phân hệ không có quyền xem thì số của phân hệ đó để 0, không gửi về trình duyệt. */
  async dashboard(params: z.infer<typeof periodSchema>, actor: Actor): Promise<Dashboard> {
    this.assertAny(actor, ['salesAnalytics', 'cash', 'bank']);
    const can = (fn: FunctionKey) => levelOf(actor.role, fn) !== 'none';
    const full = await this.compute(actor, () => dashboardDb.get(params), { kind: 'dashboard', window: this.windowOf(params.from, params.to) });
    const money = can('cash') || can('bank');
    return {
      ...full,
      ...(can('salesAnalytics') ? {} : { revenue: 0, prevRevenue: 0, cogs: 0, uncostedRevenue: 0, topItems: [] }),
      cash: can('cash') ? full.cash : 0,
      bank: can('bank') ? full.bank : 0,
      months: full.months.map((m) => ({
        ...m,
        ...(can('salesAnalytics') ? {} : { revenue: 0, uncosted: 0, cogs: 0 }),
        ...(money ? {} : { receipts: 0, payments: 0 }),
      })),
      receivable: can('receivables') ? full.receivable : emptyDebt(),
      payable: can('payables') ? full.payable : emptyDebt(),
      stock: can('stock') ? full.stock : { value: 0, out: 0, negative: 0, belowMin: 0 },
    };
  }
}
