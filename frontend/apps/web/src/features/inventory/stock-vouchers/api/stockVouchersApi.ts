import type { PurchaseVoucherListParams, ReturnableIssue, StockReceipt, StockReceiptInput, StockVoucherRow } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface StockVouchersApi {
  list: (params: PurchaseVoucherListParams) => Promise<StockVoucherRow[]>;
  get: (id: string) => Promise<StockReceipt>;
  create: (input: StockReceiptInput) => Promise<StockReceipt>;
  update: (id: string, input: StockReceiptInput) => Promise<StockReceipt>;
  remove: (id: string) => Promise<void>;
  nextNo: () => Promise<string>;
  findByReference: (referenceNote: string) => Promise<StockReceipt | null>;
  returnableIssues: () => Promise<ReturnableIssue[]>;
}

export const stockVouchersApi: StockVouchersApi = {
      list: ({ from, to }) => http.get<StockVoucherRow[]>(`/stock-vouchers${query({ from, to })}`),
      get: (id) => http.get<StockReceipt>(`/stock-vouchers/${id}`),
      create: (input) => http.post<StockReceipt>('/stock-vouchers', input),
      update: (id, input) => http.put<StockReceipt>(`/stock-vouchers/${id}`, input),
      remove: (id) => http.delete(`/stock-vouchers/${id}`),
      nextNo: async () => (await http.get<{ no: string }>('/stock-vouchers/next-no')).no,
      findByReference: async (note) => (await http.get<StockReceipt | null>(`/stock-vouchers/by-reference${query({ note })}`)) ?? null,
      returnableIssues: () => http.get<ReturnableIssue[]>('/stock-vouchers/returnable-issues'),
    };
