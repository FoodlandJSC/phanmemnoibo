import type { PurchaseReturn, PurchaseReturnInput, PurchaseVoucherListParams, ReturnSource } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface ReturnNumbers {
  issueNo: string;
  cashNo: string;
  debitNo: string;
  invoiceNo: string;
}

interface PurchaseReturnsApi {
  list: (params: PurchaseVoucherListParams) => Promise<PurchaseReturn[]>;
  get: (id: string) => Promise<PurchaseReturn>;
  create: (input: PurchaseReturnInput) => Promise<PurchaseReturn>;
  update: (id: string, input: PurchaseReturnInput) => Promise<PurchaseReturn>;
  remove: (id: string) => Promise<void>;
  nextNumbers: () => Promise<ReturnNumbers>;
  /** Dòng chứng từ mua còn trả lại được. */
  sources: (isStockOut: boolean, exceptId?: string) => Promise<ReturnSource[]>;
}

export const purchaseReturnsApi: PurchaseReturnsApi = {
      list: ({ from, to }) => http.get<PurchaseReturn[]>(`/purchase-returns${query({ from, to })}`),
      get: (id) => http.get<PurchaseReturn>(`/purchase-returns/${id}`),
      create: (input) => http.post<PurchaseReturn>('/purchase-returns', input),
      update: (id, input) => http.put<PurchaseReturn>(`/purchase-returns/${id}`, input),
      remove: (id) => http.delete(`/purchase-returns/${id}`),
      nextNumbers: () => http.get<ReturnNumbers>('/purchase-returns/next-numbers'),
      sources: (isStockOut, exceptId) => http.get<ReturnSource[]>(`/purchase-returns/sources${query({ stockOut: String(isStockOut), exceptId })}`),
    };
