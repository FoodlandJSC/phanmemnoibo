import type { PurchaseReturnInput, PurchaseVoucherListParams } from '@foodland/shared';
import { purchaseReturnsDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const purchaseReturnsApi = {
  list: (params: PurchaseVoucherListParams) => purchaseReturnsDb.list(params),
  get: (id: string) => purchaseReturnsDb.get(id),
  create: (input: PurchaseReturnInput) => purchaseReturnsDb.create(input),
  update: (id: string, input: PurchaseReturnInput) => purchaseReturnsDb.update(id, input),
  remove: (id: string) => purchaseReturnsDb.remove(id),
  nextNumbers: () => purchaseReturnsDb.nextNumbers(),
  /** Dòng chứng từ mua còn trả lại được. */
  sources: (isStockOut: boolean, exceptId?: string) => purchaseReturnsDb.sources(isStockOut, exceptId),
};
