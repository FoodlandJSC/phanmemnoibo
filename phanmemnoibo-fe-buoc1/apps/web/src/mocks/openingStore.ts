import type { AccountOpening, BankOpening, PartnerOpening } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, EMPLOYEES_SEED, SUPPLIERS_SEED } from './catalogSeed';

/** [GIẢ ĐỊNH] Số dư đầu kỳ ghi ngày 31/12 năm trước, giống CCDC đầu kỳ. */
export const OPENING_DATE = dayjs().subtract(1, 'year').endOf('year').format(ISO_DATE);

/** Số dư đầu kỳ mẫu (số giả). Kho không phụ thuộc kho dữ liệu khác để nơi nào cũng đọc được. */
export const openingStore = {
  accounts: [{ id: 'oa-1111', accountNo: '1111', debit: 100_000_000, credit: 0 }] as AccountOpening[],
  banks: [{ id: 'ob-1', bankAccountId: 'ba-1', accountNo: '1121', debit: 50_000_000, credit: 0 }] as BankOpening[],
  partners: [
    { id: 'op-1', kind: 'customer', accountNo: '131', partnerId: CUSTOMERS_SEED[1]!.id, debit: 3_500_000, credit: 0, details: [], invoices: [] },
    { id: 'op-2', kind: 'vendor', accountNo: '331', partnerId: SUPPLIERS_SEED[2]!.id, debit: 0, credit: 2_000_000, details: [], invoices: [] },
    { id: 'op-3', kind: 'employee', accountNo: '141', partnerId: EMPLOYEES_SEED[1]!.id, debit: 1_000_000, credit: 0, details: [], invoices: [] },
  ] as PartnerOpening[],
};

const net = (rows: { debit: number; credit: number }[]) => rows.reduce((sum, r) => sum + r.debit - r.credit, 0);

export const openingCashBalance = () => net(openingStore.accounts.filter((a) => a.accountNo.startsWith('111')));
export const openingBankBalance = (bankAccountId?: string | null) =>
  net(openingStore.banks.filter((b) => !bankAccountId || b.bankAccountId === bankAccountId));

const lists = () => [openingStore.accounts, openingStore.banks, openingStore.partners];
export const openingUsesAccount = (accountNo: string) => lists().some((list) => list.some((r) => r.accountNo === accountNo));
export function renameOpeningAccount(from: string, to: string) {
  for (const list of lists()) for (const row of list) if (row.accountNo === from) row.accountNo = to;
}

/** Một khoản công nợ đầu kỳ: còn phải thu (trả) `owed` hoặc thu (trả) trước `prepaid`. */
export interface OpeningDebtDoc {
  id: string;
  docNo: string;
  date: string;
  invoiceNo: string;
  invoiceDate: string | null;
  dueDate: string | null;
  amount: number;
  owed: number;
  prepaid: number;
  employeeId: string | null;
}

/**
 * Các khoản công nợ của một đối tượng khách hàng, nhà cung cấp. Có chi tiết hóa đơn thì mỗi hóa đơn một khoản;
 * [GIẢ ĐỊNH] phần số dư chưa có hóa đơn (hoặc hóa đơn vượt số dư) gom vào một khoản "OPN" để tổng luôn khớp số dư.
 */
export function partnerOpeningDocs(row: PartnerOpening): OpeningDebtDoc[] {
  const vendor = row.kind === 'vendor';
  const rest = (owed: number, prepaid: number): OpeningDebtDoc => ({
    id: row.id, docNo: 'OPN', date: OPENING_DATE, invoiceNo: '', invoiceDate: null, dueDate: null, amount: owed, owed, prepaid, employeeId: null,
  });
  if (row.invoices.length === 0) return [rest(vendor ? row.credit : row.debit, vendor ? row.debit : row.credit)];
  const docs = row.invoices.map((v): OpeningDebtDoc => ({
    id: v.id,
    docNo: v.docNo,
    date: v.date || OPENING_DATE,
    invoiceNo: v.docNo,
    invoiceDate: v.date || null,
    dueDate: v.dueDate,
    amount: Math.max(v.amount, v.outstanding),
    owed: v.outstanding,
    prepaid: v.prepaid,
    employeeId: v.employeeId,
  }));
  const net = vendor ? row.credit - row.debit : row.debit - row.credit;
  const left = net - row.invoices.reduce((sum, v) => sum + v.outstanding - v.prepaid, 0);
  if (left !== 0) docs.push(rest(Math.max(left, 0), Math.max(-left, 0)));
  return docs;
}

export const openingUsesEmployee = (employeeId: string) =>
  openingStore.partners.some((p) => [...p.details, ...p.invoices].some((line) => line.employeeId === employeeId));
