import type { AuditEntry, OpenSalesOrderLine, QuoteSourceLine, SalesOrder, SalesOrderInput, SalesOrderListParams } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface SalesOrdersApi {
  list: (params: SalesOrderListParams) => Promise<SalesOrder[]>;
  get: (id: string) => Promise<SalesOrder>;
  create: (input: SalesOrderInput) => Promise<SalesOrder>;
  update: (id: string, input: SalesOrderInput) => Promise<SalesOrder>;
  remove: (id: string) => Promise<void>;
  nextNo: () => Promise<string>;
  /** Dòng đơn còn phải giao. */
  openLines: () => Promise<OpenSalesOrderLine[]>;
  /** Dòng báo giá để lập đơn hoặc chứng từ bán. */
  quoteLines: () => Promise<QuoteSourceLine[]>;
  /** Ai lập, ai sửa đơn lúc nào, đổi gì. */
  history: (id: string) => Promise<AuditEntry[]>;
}

export const salesOrdersApi: SalesOrdersApi = {
      list: ({ from, to }) => http.get<SalesOrder[]>(`/sales-orders${query({ from, to })}`),
      get: (id) => http.get<SalesOrder>(`/sales-orders/${id}`),
      create: (input) => http.post<SalesOrder>('/sales-orders', input),
      update: (id, input) => http.put<SalesOrder>(`/sales-orders/${id}`, input),
      remove: (id) => http.delete(`/sales-orders/${id}`),
      nextNo: async () => (await http.get<{ no: string }>('/sales-orders/next-no')).no,
      openLines: () => http.get<OpenSalesOrderLine[]>('/sales-orders/open-lines'),
      quoteLines: () => http.get<QuoteSourceLine[]>('/sales-orders/quote-lines'),
      history: (id) => http.get<AuditEntry[]>(`/sales-orders/${id}/history`),
    };
