import type { SalesVoucherInput, SalesVoucherListParams } from '@foodland/shared';
import { salesVouchersDb } from '@/mocks/audited';

/** Khi có backend chỉ thay thân hàm, giữ chữ ký. */
export const salesVouchersApi = {
  list: (params: SalesVoucherListParams) => salesVouchersDb.list(params),
  get: (id: string) => salesVouchersDb.get(id),
  create: (input: SalesVoucherInput) => salesVouchersDb.create(input),
  update: (id: string, input: SalesVoucherInput) => salesVouchersDb.update(id, input),
  remove: (id: string) => salesVouchersDb.remove(id),
  pendingIssue: () => salesVouchersDb.pendingIssue(),
  nextNumbers: () => salesVouchersDb.nextNumbers(),
  customerPrices: (customerId: string) => salesVouchersDb.customerPrices(customerId),
};
