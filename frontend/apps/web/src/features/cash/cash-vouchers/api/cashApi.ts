import type {
  BankPayMethod, CashKind, CashLiability, CashListParams, CashListRow, CashMethod, CashVoucher, CashVoucherInput, ImportTaxDoc, LiabilityKind, SettleDoc,
} from '@foodland/shared';
import { http, query } from '@/shared/api/http';

export interface SettleItem {
  doc: SettleDoc;
  amount: number;
  discount: number;
}

export interface SettleArgs {
  kind: CashKind;
  method: CashMethod;
  bankPayMethod?: BankPayMethod | null;
  partner: { id: string; code: string; name: string; address: string };
  date: string;
  total: number;
  employeeId: string | null;
  items: SettleItem[];
}

export interface PayLiabilitiesArgs {
  kind: LiabilityKind;
  method: CashMethod;
  bankPayMethod?: BankPayMethod | null;
  date: string;
  items: { liability: CashLiability; amount: number }[];
}

export interface SettleBatchArgs {
  method: CashMethod;
  date: string;
  employeeId: string | null;
  items: SettleItem[];
}

const toItem = ({ doc, amount, discount }: SettleItem) => ({ docKind: doc.docKind, docId: doc.docId, voucherNo: doc.voucherNo, amount, discount });

export const cashApi = {
  list: (params: CashListParams) =>
    http.get<CashListRow[]>(`/cash${query({ from: params.from, to: params.to, method: params.method, bankAccountId: params.bankAccountId ?? undefined })}`),
  balance: (method: CashMethod, bankAccountId?: string | null) =>
    http.get<{ balance: number }>(`/cash/balance${query({ method, bankAccountId: bankAccountId ?? undefined })}`).then((r) => r.balance),
  get: (id: string) => http.get<CashVoucher>(`/cash/${id}`),
  create: (input: CashVoucherInput) => http.post<CashVoucher>('/cash', input),
  update: (id: string, input: CashVoucherInput) => http.put<CashVoucher>(`/cash/${id}`, input),
  remove: (id: string) => http.delete(`/cash/${id}`),
  nextNumber: (kind: CashKind, method: CashMethod = 'cash', bankPayMethod: BankPayMethod | null = null) =>
    http.get<{ no: string }>(`/cash/next-number${query({ kind, method, bankPayMethod: bankPayMethod ?? undefined })}`).then((r) => r.no),
  settleDocs: (kind: CashKind, partnerId: string | null, asOf: string, range?: { from: string; to: string }) =>
    http.get<SettleDoc[]>(`/cash/settle-docs${query({ kind, partnerId: partnerId ?? undefined, asOf, from: range?.from, to: range?.to })}`),
  settle: ({ partner, items, ...args }: SettleArgs) => http.post<CashVoucher>('/cash/settle', { ...args, partnerId: partner.id, items: items.map(toItem) }),
  liabilities: (kind: LiabilityKind) => http.get<CashLiability[]>(`/cash/liabilities${query({ kind })}`),
  importTaxDocs: () => http.get<ImportTaxDoc[]>('/cash/import-tax-docs'),
  payLiabilities: ({ items, ...args }: PayLiabilitiesArgs) =>
    http.post<CashVoucher>('/cash/pay-liabilities', { ...args, items: items.map(({ liability, amount }) => ({ name: liability.name, account: liability.account, amount })) }),
  settleBatch: ({ items, ...args }: SettleBatchArgs) =>
    http.post<CashVoucher[]>('/cash/settle-batch', { ...args, items: items.map((i) => ({ ...toItem(i), partnerId: i.doc.partnerId })) }),
};
