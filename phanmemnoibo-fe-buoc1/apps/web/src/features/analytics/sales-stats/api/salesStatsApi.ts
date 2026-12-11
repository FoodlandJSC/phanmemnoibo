import type { BreakdownBy, ISODate, SalesAnalyticsParams } from '@foodland/shared';
import { salesAnalyticsDb } from '@/mocks/salesAnalyticsDb';

/** Khi có backend chỉ thay thân hàm, giữ chữ ký. */
export const salesStatsApi = {
  overview: (params: SalesAnalyticsParams) => salesAnalyticsDb.overview(params),
  items: (params: SalesAnalyticsParams) => salesAnalyticsDb.items(params),
  customers: (params: SalesAnalyticsParams) => salesAnalyticsDb.customers(params),
  breakdown: (params: SalesAnalyticsParams, by: BreakdownBy) => salesAnalyticsDb.breakdown(params, by),
  staff: (params: SalesAnalyticsParams) => salesAnalyticsDb.staff(params),
  detail: (params: SalesAnalyticsParams, includeAssigned: boolean) => salesAnalyticsDb.detail(params, includeAssigned),
  orderLines: (voucherId: string) => salesAnalyticsDb.orderLines(voucherId),
  customerHistory: (customerId: string, from: ISODate, to: ISODate) => salesAnalyticsDb.customerHistory(customerId, from, to),
};
