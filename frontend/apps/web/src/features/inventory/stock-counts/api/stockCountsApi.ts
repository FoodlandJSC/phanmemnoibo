import type { StockCount, StockCountInput } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface StockCountsApi {
  list: () => Promise<StockCount[]>;
  create: (input: StockCountInput) => Promise<StockCount>;
  update: (id: string, input: StockCountInput) => Promise<StockCount>;
  remove: (id: string) => Promise<void>;
  nextNo: () => Promise<string>;
  /** Số tồn theo sổ đến ngày, khóa là "mã hàng|mã kho". */
  balances: (toDate: string, warehouseCodes: string[]) => Promise<Record<string, number>>;
}

export const stockCountsApi: StockCountsApi = {
      list: () => http.get<StockCount[]>('/stock-counts'),
      create: (input) => http.post<StockCount>('/stock-counts', input),
      update: (id, input) => http.put<StockCount>(`/stock-counts/${id}`, input),
      remove: (id) => http.delete(`/stock-counts/${id}`),
      nextNo: async () => (await http.get<{ no: string }>('/stock-counts/next-no')).no,
      balances: (toDate, warehouseCodes) => http.get<Record<string, number>>(`/stock-counts/balances${query({ toDate, warehouses: warehouseCodes.join(',') })}`),
    };
