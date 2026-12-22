import type { PurchaseOrder, PurchaseOrderInput, PurchaseOrderListParams, PurchaseOrderSummary } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface PurchaseOrdersApi {
  list: (params: PurchaseOrderListParams) => Promise<PurchaseOrderSummary[]>;
  get: (id: string) => Promise<PurchaseOrder>;
  create: (input: PurchaseOrderInput) => Promise<PurchaseOrder>;
  update: (id: string, input: PurchaseOrderInput) => Promise<PurchaseOrder>;
  remove: (id: string) => Promise<void>;
  nextOrderNo: () => Promise<string>;
}

export const purchaseOrdersApi: PurchaseOrdersApi = {
      list: ({ from, to, status }) => http.get<PurchaseOrderSummary[]>(`/purchase-orders${query({ from, to, status })}`),
      get: (id) => http.get<PurchaseOrder>(`/purchase-orders/${id}`),
      create: (input) => http.post<PurchaseOrder>('/purchase-orders', input),
      update: (id, input) => http.put<PurchaseOrder>(`/purchase-orders/${id}`, input),
      remove: (id) => http.delete(`/purchase-orders/${id}`),
      nextOrderNo: async () => (await http.get<{ orderNo: string }>('/purchase-orders/next-no')).orderNo,
    };
