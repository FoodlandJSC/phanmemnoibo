import type {
  BreakdownBy,
  BreakdownRow,
  CustomerStat,
  ISODate,
  ItemStat,
  OrderLine,
  PurchaseLine,
  SalesAnalyticsParams,
  SalesDrill,
  SalesMatrix,
  SalesOverview,
  StaffStat,
} from '@foodland/shared';
import { http } from '@/shared/api/http';

const stats = <T>(method: string, body: object) => http.post<T>(`/sales-stats/${method}`, body);

export const salesStatsApi = {
  overview: (params: SalesAnalyticsParams) => stats<SalesOverview>('overview', { params }),
  items: (params: SalesAnalyticsParams) => stats<ItemStat[]>('items', { params }),
  customers: (params: SalesAnalyticsParams) => stats<CustomerStat[]>('customers', { params }),
  breakdown: (params: SalesAnalyticsParams, by: BreakdownBy) => stats<BreakdownRow[]>('breakdown', { params, by }),
  matrix: (params: SalesAnalyticsParams, by: BreakdownBy) => stats<SalesMatrix>('matrix', { params, by }),
  staff: (params: SalesAnalyticsParams) => stats<StaffStat[]>('staff', { params }),
  detail: (params: SalesAnalyticsParams, includeAssigned: boolean) => stats<SalesDrill>('detail', { params, includeAssigned }),
  orderLines: (voucherId: string) => stats<OrderLine[]>(`order-lines/${voucherId}`, {}),
  customerHistory: (customerId: string, from: ISODate, to: ISODate) => stats<PurchaseLine[]>(`customer-history/${customerId}`, { from, to }),
};
