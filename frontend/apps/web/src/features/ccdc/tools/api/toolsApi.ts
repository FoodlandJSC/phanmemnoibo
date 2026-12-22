import type { Tool, ToolBulkRow, ToolInput, ToolSourceKind, ToolSourceLine, ToolSourceVoucher } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

export const toolsApi = {
  list: () => http.get<Tool[]>('/tools'),
  get: (id: string) => http.get<Tool>(`/tools/${id}`),
  create: (input: ToolInput) => http.post<Tool>('/tools', input),
  update: (id: string, input: ToolInput) => http.put<Tool>(`/tools/${id}`, input),
  remove: (id: string) => http.delete(`/tools/${id}`),
  nextNo: () => http.get<{ no: string }>('/tools/next-no').then((r) => r.no),
  createMany: (rows: ToolBulkRow[]) => http.post<Tool[]>('/tools/bulk', { rows }),
  nextCodes: (count: number, taken: { codes: string[]; voucherNos: string[] }) => http.post<{ codes: string[]; voucherNos: string[] }>('/tools/next-codes', { count, ...taken }),
  sourceLines: (kind: ToolSourceKind, from: string, to: string) => http.get<ToolSourceLine[]>(`/tools/source-lines${query({ kind, from, to })}`),
  sourceVouchers: (from: string, to: string) => http.get<ToolSourceVoucher[]>(`/tools/source-vouchers${query({ from, to })}`),
};
