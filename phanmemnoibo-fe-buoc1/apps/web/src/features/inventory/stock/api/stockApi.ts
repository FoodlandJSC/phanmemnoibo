import type { OpeningStockLine, StockDetail, StockRow } from '@foodland/shared';
import { openingDb } from '@/mocks/openingDb';
import { stockDb } from '@/mocks/stockDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const stockApi = {
  overview: (warehouseCodes: string[], priceFrom: string, priceTo: string): Promise<StockRow[]> =>
    stockDb.overview(warehouseCodes, priceFrom, priceTo),
  detail: (itemId: string, warehouseCodes: string[]): Promise<StockDetail> => stockDb.detail(itemId, warehouseCodes),
  openingLines: (): Promise<OpeningStockLine[]> => openingDb.stockLines(),
  saveOpening: (input: { lines: OpeningStockLine[]; performerId: string }): Promise<void> => openingDb.saveStock(input.lines, input.performerId),
};
