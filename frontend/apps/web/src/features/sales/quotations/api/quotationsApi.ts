import type { Quotation, QuotationInput, QuotationListParams } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface QuotationsApi {
  list: (params: QuotationListParams) => Promise<Quotation[]>;
  get: (id: string) => Promise<Quotation>;
  create: (input: QuotationInput) => Promise<Quotation>;
  update: (id: string, input: QuotationInput) => Promise<Quotation>;
  remove: (id: string) => Promise<void>;
  nextNo: () => Promise<string>;
}

export const quotationsApi: QuotationsApi = {
      list: ({ from, to }) => http.get<Quotation[]>(`/quotations${query({ from, to })}`),
      get: (id) => http.get<Quotation>(`/quotations/${id}`),
      create: (input) => http.post<Quotation>('/quotations', input),
      update: (id, input) => http.put<Quotation>(`/quotations/${id}`, input),
      remove: (id) => http.delete(`/quotations/${id}`),
      nextNo: async () => (await http.get<{ quoteNo: string }>('/quotations/next-no')).quoteNo,
    };
