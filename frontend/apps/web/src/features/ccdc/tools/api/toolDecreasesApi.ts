import type { ToolDecreaseCandidate, ToolDecreaseVoucher, ToolDecreaseVoucherInput } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

const base = '/tool-decreases';

export const toolDecreasesApi = {
  list: () => http.get<ToolDecreaseVoucher[]>(base),
  get: (id: string) => http.get<ToolDecreaseVoucher>(`${base}/${id}`),
  candidates: (exceptId?: string) => http.get<ToolDecreaseCandidate[]>(`${base}/candidates${query({ exceptId })}`),
  create: (input: ToolDecreaseVoucherInput) => http.post<ToolDecreaseVoucher>(base, input),
  update: (id: string, input: ToolDecreaseVoucherInput) => http.put<ToolDecreaseVoucher>(`${base}/${id}`, input),
  remove: (id: string) => http.delete(`${base}/${id}`),
  nextNo: () => http.get<{ no: string }>(`${base}/next-no`).then((r) => r.no),
};
