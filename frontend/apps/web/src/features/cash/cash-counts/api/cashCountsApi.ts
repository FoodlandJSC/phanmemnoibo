import type { CashCount, CashCountDetail, CashCountInput, CashReconcileRow } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

export const cashCountsApi = {
  list: () => http.get<CashCount[]>('/cash-counts'),
  get: (id: string) => http.get<CashCountDetail>(`/cash-counts/${id}`),
  create: (input: CashCountInput) => http.post<CashCount>('/cash-counts', input),
  update: (id: string, input: CashCountInput) => http.put<CashCount>(`/cash-counts/${id}`, input),
  remove: (id: string) => http.delete(`/cash-counts/${id}`),
  nextNo: () => http.get<{ no: string }>('/cash-counts/next-no').then((r) => r.no),
  bookBalance: (toDate: string) => http.get<{ balance: number }>(`/cash-counts/book-balance${query({ toDate })}`).then((r) => r.balance),
  linkAdjustment: (id: string, voucherId: string) => http.put<CashCount>(`/cash-counts/${id}/adjustment`, { voucherId }),
  reconcile: (toDate: string) => http.get<CashReconcileRow[]>(`/cash-counts/reconcile${query({ toDate })}`),
};
