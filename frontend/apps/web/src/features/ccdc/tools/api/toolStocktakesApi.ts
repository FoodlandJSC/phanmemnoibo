import type { ISODate, ToolStocktake, ToolStocktakeInput, ToolStocktakeLine } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

const base = '/tool-stocktakes';

export const toolStocktakesApi = {
  list: () => http.get<ToolStocktake[]>(base),
  get: (id: string) => http.get<ToolStocktake>(`${base}/${id}`),
  propose: (countDate: ISODate) => http.get<ToolStocktakeLine[]>(`${base}/propose${query({ countDate })}`),
  create: (input: ToolStocktakeInput) => http.post<ToolStocktake>(base, input),
  update: (id: string, input: ToolStocktakeInput) => http.put<ToolStocktake>(`${base}/${id}`, input),
  remove: (id: string) => http.delete(`${base}/${id}`),
  nextNo: () => http.get<{ no: string }>(`${base}/next-no`).then((r) => r.no),
};
