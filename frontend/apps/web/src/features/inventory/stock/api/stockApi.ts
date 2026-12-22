import type { OpeningStockLine, StockDetail, StockRow } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface StockApi {
  overview: (warehouseCodes: string[], priceFrom: string, priceTo: string) => Promise<StockRow[]>;
  detail: (itemId: string, warehouseCodes: string[]) => Promise<StockDetail>;
  openingLines: () => Promise<OpeningStockLine[]>;
  saveOpening: (input: { lines: OpeningStockLine[]; performerId: string }) => Promise<void>;
}

export const stockApi: StockApi = {
  overview: (warehouseCodes, priceFrom, priceTo) => http.get<StockRow[]>(`/stock/overview${query({ warehouses: warehouseCodes.join(','), priceFrom, priceTo })}`),
  detail: (itemId, warehouseCodes) => http.get<StockDetail>(`/stock/detail/${itemId}${query({ warehouses: warehouseCodes.join(',') })}`),
  openingLines: () => http.get<OpeningStockLine[]>('/opening/stock-lines'),
  saveOpening: (input) => http.put('/opening/stock-lines', input),
};
