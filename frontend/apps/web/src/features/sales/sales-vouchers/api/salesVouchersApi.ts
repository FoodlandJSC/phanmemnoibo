import type { SalesVoucher, SalesVoucherInput, SalesVoucherListParams } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface SalesNumbers {
  voucherNo: string;
  cashNo: string;
  bankNo: string;
  issueNo: string;
}

interface SalesVouchersApi {
  list: (params: SalesVoucherListParams) => Promise<SalesVoucher[]>;
  get: (id: string) => Promise<SalesVoucher>;
  create: (input: SalesVoucherInput) => Promise<SalesVoucher>;
  update: (id: string, input: SalesVoucherInput) => Promise<SalesVoucher>;
  remove: (id: string) => Promise<void>;
  pendingIssue: () => Promise<SalesVoucher[]>;
  nextNumbers: () => Promise<SalesNumbers>;
  customerPrices: (customerId: string) => Promise<Record<string, number>>;
}

export const salesVouchersApi: SalesVouchersApi = {
      list: ({ from, to }) => http.get<SalesVoucher[]>(`/sales-vouchers${query({ from, to })}`),
      get: (id) => http.get<SalesVoucher>(`/sales-vouchers/${id}`),
      create: (input) => http.post<SalesVoucher>('/sales-vouchers', input),
      update: (id, input) => http.put<SalesVoucher>(`/sales-vouchers/${id}`, input),
      remove: (id) => http.delete(`/sales-vouchers/${id}`),
      pendingIssue: () => http.get<SalesVoucher[]>('/sales-vouchers/pending-issue'),
      nextNumbers: () => http.get<SalesNumbers>('/sales-vouchers/next-numbers'),
      customerPrices: (customerId) => http.get<Record<string, number>>(`/sales-vouchers/customer-prices/${customerId}`),
    };
