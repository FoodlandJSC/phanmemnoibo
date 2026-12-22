import type { CostAllocationItem, CostAllocationVoucher, CostAllocationVoucherInput, CostDistribution } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

const base = '/tool-allocations';

export const costAllocationsApi = {
  list: () => http.get<CostAllocationVoucher[]>(base),
  get: (id: string) => http.get<CostAllocationVoucher>(`${base}/${id}`),
  findByPeriod: (month: number, year: number) => http.get<{ voucher: CostAllocationVoucher | null }>(`${base}/by-period${query({ month, year })}`).then((r) => r.voucher),
  propose: (month: number, year: number) => http.get<{ items: CostAllocationItem[]; distributions: CostDistribution[] }>(`${base}/propose${query({ month, year })}`),
  create: (input: CostAllocationVoucherInput) => http.post<CostAllocationVoucher>(base, input),
  update: (id: string, input: CostAllocationVoucherInput) => http.put<CostAllocationVoucher>(`${base}/${id}`, input),
  remove: (id: string) => http.delete(`${base}/${id}`),
  nextNo: () => http.get<{ no: string }>(`${base}/next-no`).then((r) => r.no),
};
