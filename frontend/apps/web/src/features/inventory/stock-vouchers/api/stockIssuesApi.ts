import type { StockIssueDoc, StockIssueDocInput } from '@foodland/shared';
import { http } from '@/shared/api/http';

interface StockIssuesApi {
  get: (id: string) => Promise<StockIssueDoc>;
  create: (input: StockIssueDocInput) => Promise<StockIssueDoc>;
  update: (id: string, input: StockIssueDocInput) => Promise<StockIssueDoc>;
  remove: (id: string) => Promise<void>;
  nextNo: () => Promise<string>;
}

export const stockIssuesApi: StockIssuesApi = {
      get: (id) => http.get<StockIssueDoc>(`/stock-issues/${id}`),
      create: (input) => http.post<StockIssueDoc>('/stock-issues', input),
      update: (id, input) => http.put<StockIssueDoc>(`/stock-issues/${id}`, input),
      remove: (id) => http.delete(`/stock-issues/${id}`),
      nextNo: async () => (await http.get<{ no: string }>('/stock-issues/next-no')).no,
    };
