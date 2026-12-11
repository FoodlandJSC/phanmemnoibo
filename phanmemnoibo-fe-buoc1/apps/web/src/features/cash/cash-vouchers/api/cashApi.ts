import type { BankPayMethod, CashKind, CashLiability, CashListParams, CashMethod, CashVoucherInput, ImportTaxDoc, LiabilityKind } from '@foodland/shared';
import { cashDb } from '@/mocks/audited';
import type { SettleItem } from '@/mocks/cashDb';

export type { SettleItem };

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const cashApi = {
  list: (params: CashListParams) => cashDb.list(params),
  balance: (method: CashMethod, bankAccountId?: string | null) => cashDb.balance(method, undefined, bankAccountId),
  get: (id: string) => cashDb.get(id),
  create: (input: CashVoucherInput) => cashDb.create(input),
  update: (id: string, input: CashVoucherInput) => cashDb.update(id, input),
  remove: (id: string) => cashDb.remove(id),
  nextNumber: (kind: CashKind, method: CashMethod = 'cash', bankPayMethod: BankPayMethod | null = null) => cashDb.nextNumber(kind, method, bankPayMethod),
  settleDocs: (kind: CashKind, partnerId: string | null, asOf: string, range?: { from: string; to: string }) =>
    cashDb.settleDocs(kind, partnerId, asOf, range),
  settle: (args: Parameters<typeof cashDb.settle>[0]) => cashDb.settle(args),
  liabilities: (kind: LiabilityKind): Promise<CashLiability[]> => cashDb.liabilities(kind),
  importTaxDocs: (): Promise<ImportTaxDoc[]> => cashDb.importTaxDocs(),
  payLiabilities: (args: Parameters<typeof cashDb.payLiabilities>[0]) => cashDb.payLiabilities(args),
  settleBatch: (args: Parameters<typeof cashDb.settleBatch>[0]) => cashDb.settleBatch(args),
};
