import type { SalesReturn, SalesReturnInput, SalesReturnListParams, SalesReturnSource, SoldIssue } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface ReturnNumbers {
  debitNo: string;
  cashNo: string;
  receiptNo: string;
}

interface SalesReturnsApi {
  list: (params: SalesReturnListParams) => Promise<SalesReturn[]>;
  get: (id: string) => Promise<SalesReturn>;
  create: (input: SalesReturnInput) => Promise<SalesReturn>;
  update: (id: string, input: SalesReturnInput) => Promise<SalesReturn>;
  remove: (id: string) => Promise<void>;
  nextNumbers: () => Promise<ReturnNumbers>;
  /** Dòng chứng từ bán còn nhận lại được. */
  sources: (type: SalesReturn['type'], exceptId?: string) => Promise<SalesReturnSource[]>;
  /** Các lần xuất bán có lô, để chọn "Số phiếu xuất". */
  soldIssues: () => Promise<SoldIssue[]>;
}

export const salesReturnsApi: SalesReturnsApi = {
      list: ({ from, to }) => http.get<SalesReturn[]>(`/sales-returns${query({ from, to })}`),
      get: (id) => http.get<SalesReturn>(`/sales-returns/${id}`),
      create: (input) => http.post<SalesReturn>('/sales-returns', input),
      update: (id, input) => http.put<SalesReturn>(`/sales-returns/${id}`, input),
      remove: (id) => http.delete(`/sales-returns/${id}`),
      nextNumbers: () => http.get<ReturnNumbers>('/sales-returns/next-numbers'),
      sources: (type, exceptId) => http.get<SalesReturnSource[]>(`/sales-returns/sources${query({ type, exceptId })}`),
      soldIssues: () => http.get<SoldIssue[]>('/sales-returns/sold-issues'),
    };
