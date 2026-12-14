import type { PurchaseVoucherListParams, StockTransferInput } from '@foodland/shared';
import { stockTransfersDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const transfersApi = {
  list: (params: PurchaseVoucherListParams) => stockTransfersDb.list(params),
  get: (id: string) => stockTransfersDb.get(id),
  create: (input: StockTransferInput) => stockTransfersDb.create(input),
  update: (id: string, input: StockTransferInput) => stockTransfersDb.update(id, input),
  remove: (id: string) => stockTransfersDb.remove(id),
  nextNo: () => stockTransfersDb.nextNo(),
};
