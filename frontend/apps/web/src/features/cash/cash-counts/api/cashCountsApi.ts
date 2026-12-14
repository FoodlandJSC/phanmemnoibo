import type { CashCount, CashCountDetail, CashCountInput, CashReconcileRow } from '@foodland/shared';
import { cashCountsDb } from '@/mocks/cashCountsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const cashCountsApi = {
  list: (): Promise<CashCount[]> => cashCountsDb.list(),
  get: (id: string): Promise<CashCountDetail> => cashCountsDb.get(id),
  create: (input: CashCountInput): Promise<CashCount> => cashCountsDb.create(input),
  update: (id: string, input: CashCountInput): Promise<CashCount> => cashCountsDb.update(id, input),
  remove: (id: string): Promise<void> => cashCountsDb.remove(id),
  nextNo: (): Promise<string> => cashCountsDb.nextNo(),
  bookBalance: (toDate: string): Promise<number> => cashCountsDb.bookBalance(toDate),
  linkAdjustment: (id: string, voucherId: string): Promise<CashCount> => cashCountsDb.linkAdjustment(id, voucherId),
  reconcile: (toDate: string): Promise<CashReconcileRow[]> => cashCountsDb.reconcile(toDate),
};
