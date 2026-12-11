import type { LotAllocation } from '@foodland/shared';
import { salesVouchersDb } from '@/mocks/salesVouchersDb';

/** Khi có backend chỉ thay thân hàm, giữ chữ ký. */
export const waitingApi = {
  list: () => salesVouchersDb.waiting(),
  allocate: (allocations: LotAllocation[]) => salesVouchersDb.allocate(allocations),
  allocatedFrom: (receiptNo: string) => salesVouchersDb.allocatedFrom(receiptNo),
  unallocate: (receiptNo: string) => salesVouchersDb.unallocate(receiptNo),
};
