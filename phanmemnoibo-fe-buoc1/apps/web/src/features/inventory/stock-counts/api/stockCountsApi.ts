import type { StockCount, StockCountInput } from '@foodland/shared';
import { stockCountsDb } from '@/mocks/stockCountsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const stockCountsApi = {
  list: (): Promise<StockCount[]> => stockCountsDb.list(),
  create: (input: StockCountInput): Promise<StockCount> => stockCountsDb.create(input),
  update: (id: string, input: StockCountInput): Promise<StockCount> => stockCountsDb.update(id, input),
  remove: (id: string): Promise<void> => stockCountsDb.remove(id),
  nextNo: (): Promise<string> => stockCountsDb.nextNo(),
  balances: (toDate: string, warehouseCodes: string[]): Promise<Record<string, number>> =>
    stockCountsDb.balances(toDate, warehouseCodes),
};
