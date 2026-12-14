import type { PurchaseVoucherListParams, StockReceiptInput } from '@foodland/shared';
import { stockVouchersDb } from '@/mocks/audited';

export const stockVouchersApi = {
  list: (params: PurchaseVoucherListParams) => stockVouchersDb.list(params),
  get: (id: string) => stockVouchersDb.get(id),
  create: (input: StockReceiptInput) => stockVouchersDb.create(input),
  update: (id: string, input: StockReceiptInput) => stockVouchersDb.update(id, input),
  remove: (id: string) => stockVouchersDb.remove(id),
  nextNo: () => stockVouchersDb.nextNo(),
  findByReference: (referenceNote: string) => stockVouchersDb.findByReference(referenceNote),
  returnableIssues: () => stockVouchersDb.returnableIssues(),
};
