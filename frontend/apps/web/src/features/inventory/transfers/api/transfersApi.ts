import type { PurchaseVoucherListParams, StockTransfer, StockTransferInput, StockTransferRow } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface TransfersApi {
  list: (params: PurchaseVoucherListParams) => Promise<StockTransferRow[]>;
  get: (id: string) => Promise<StockTransfer>;
  create: (input: StockTransferInput) => Promise<StockTransfer>;
  update: (id: string, input: StockTransferInput) => Promise<StockTransfer>;
  remove: (id: string) => Promise<void>;
  nextNo: () => Promise<string>;
}

export const transfersApi: TransfersApi = {
      list: ({ from, to }) => http.get<StockTransferRow[]>(`/stock-transfers${query({ from, to })}`),
      get: (id) => http.get<StockTransfer>(`/stock-transfers/${id}`),
      create: (input) => http.post<StockTransfer>('/stock-transfers', input),
      update: (id, input) => http.put<StockTransfer>(`/stock-transfers/${id}`, input),
      remove: (id) => http.delete(`/stock-transfers/${id}`),
      nextNo: async () => (await http.get<{ no: string }>('/stock-transfers/next-no')).no,
    };
