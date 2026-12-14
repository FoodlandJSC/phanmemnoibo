/** Phần dùng chung của báo cáo công nợ phải thu (TK 131) và phải trả (TK 331). */
import {
  codesInGroup,
  debtAging,
  rangeLabels,
  type AccountObject,
  type DebtDoc,
  type DebtDocKind,
  type DebtKind,
  type ID,
  type ISODate,
  type ReportColumn,
  type ReportCustomer,
  type ReportGroup,
  type ReportParams,
  type ReportRow,
} from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { debtsDb } from './debtsDb';
import { partnerGroupsDb } from './partnerGroupsDb';
import { col, groupBy, money, sum } from './reportColumns';

export type EntryCategory = 'opening' | 'goods' | 'vat' | 'shipping' | 'discount' | 'return' | 'cash' | 'paymentDiscount';

/** Một bút toán trên TK công nợ. `debit`, `credit` là bên Nợ, bên Có của TK đó. */
export interface Entry {
  id: string;
  partnerId: ID;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  docKind: DebtDocKind;
  docId: ID;
  category: EntryCategory;
  /** Diễn giải của dòng. */
  description: string;
  /** Diễn giải chung của chứng từ. */
  general: string;
  /** TK đối ứng. */
  account: string;
  debit: number;
  credit: number;
  /** Nhân viên ghi trên chứng từ; null thì lấy nhân viên phụ trách đối tượng. */
  employeeId: ID | null;
  itemName?: string;
  unit?: string;
  quantity?: number;
  unitPrice?: number;
}

const KIND_ORDER: Record<EntryCategory, number> = { opening: 0, goods: 1, discount: 2, vat: 3, shipping: 4, return: 5, paymentDiscount: 6, cash: 7 };

/** Xếp theo ngày, số chứng từ rồi loại bút toán. */
export const sortEntries = (entries: Entry[]) =>
  entries.sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.voucherNo.localeCompare(b.voucherNo) || KIND_ORDER[a.category] - KIND_ORDER[b.category]);

export const net = (e: Entry) => e.debit - e.credit;
/** Số dư dương ở bên Nợ, âm ở bên Có. */
export const sides = (value: number) => ({ debit: Math.max(value, 0), credit: Math.max(-value, 0) });
export const docOf = (e: Entry) => ({ kind: e.docKind, id: e.docId });

/** Số dư đầu kỳ (gồm số dư ban đầu) và phát sinh trong kỳ của một tập bút toán. */
export function split(entries: Entry[], from: ISODate) {
  const before = (e: Entry) => e.category === 'opening' || e.postingDate < from;
  return { opening: sum(entries.filter(before), net), moves: entries.filter((e) => !before(e)) };
}

/** Gộp các bút toán cùng khóa thành một; khóa null thì giữ nguyên dòng. */
export function mergeEntries(entries: Entry[], keyOf: (e: Entry) => string | null, label: (e: Entry) => string): Entry[] {
  const merged = new Map<string, Entry>();
  const result: Entry[] = [];
  for (const entry of entries) {
    const key = keyOf(entry);
    if (key === null) {
      result.push(entry);
      continue;
    }
    const found = merged.get(key);
    if (found) {
      found.debit += entry.debit;
      found.credit += entry.credit;
    } else {
      const copy = { ...entry, description: label(entry) };
      merged.set(key, copy);
      result.push(copy);
    }
  }
  return result;
}

export interface DebtContext {
  params: ReportParams;
  /** Khách hàng (hoặc nhà cung cấp) qua bộ lọc tích chọn, nhóm; xếp theo mã. */
  partners: AccountObject[];
  byId: Map<ID, AccountObject>;
  employeeName: (id: ID | null) => string;
  groupName: (code: string | undefined) => string;
}

export const NO_GROUP = '<<Khác>>';
const NO_EMPLOYEE = 'Chưa gán nhân viên';

export async function debtContext(params: ReportParams, kind: DebtKind): Promise<DebtContext> {
  const [objects, groups] = await Promise.all([accountObjectsDb.list(), partnerGroupsDb.list()]);
  const picked = new Set(params.partnerIds);
  const codes = params.groupCode ? codesInGroup(groups, params.groupCode) : null;
  const partners = objects
    .filter((o) => (kind === 'receivable' ? o.isCustomer : o.isVendor) && (!picked.size || picked.has(o.id)) && (!codes || o.groupCodes.some((c) => codes.has(c))))
    .sort((a, b) => a.code.localeCompare(b.code));
  const employees = new Map(objects.filter((o) => o.isEmployee).map((o) => [o.id, o.name]));
  const names = new Map(groups.map((g) => [g.code, g.name]));
  return {
    params,
    partners,
    byId: new Map(partners.map((c) => [c.id, c])),
    employeeName: (id) => (id ? (employees.get(id) ?? NO_EMPLOYEE) : NO_EMPLOYEE),
    groupName: (code) => (code ? (names.get(code) ?? code) : NO_GROUP),
  };
}

export const balanceColumns = (prefix: string, title: string, extra: Partial<ReportColumn> = {}) => [
  money(`${prefix}Debit`, 'Nợ', { group: title, ...extra }),
  money(`${prefix}Credit`, 'Có', { group: title, ...extra }),
];
export const partnerTitle = (c: AccountObject) => `${c.code} — ${c.name}`;

/** Đầu kỳ, phát sinh, cuối kỳ theo đối tượng. */
export function turnover(ctx: DebtContext, entries: Entry[]) {
  const byPartner = groupBy(entries, (e) => e.partnerId);
  return ctx.partners.flatMap((partner) => {
    const own = byPartner.get(partner.id) ?? [];
    const { opening, moves } = split(own, ctx.params.from);
    const debit = sum(moves, (e) => e.debit);
    const credit = sum(moves, (e) => e.credit);
    const closing = opening + debit - credit;
    if (ctx.params.onlyActive && !opening && !moves.length) return [];
    if (ctx.params.hideZero && !closing) return [];
    return [{ partner, opening, debit, credit, closing }];
  });
}

export const turnoverColumns = [
  ...balanceColumns('open', 'Số dư đầu kỳ'),
  money('debit', 'Nợ', { group: 'Số phát sinh' }),
  money('credit', 'Có', { group: 'Số phát sinh' }),
  ...balanceColumns('close', 'Số dư cuối kỳ'),
];
export const turnoverCells = (t: { opening: number; debit: number; credit: number; closing: number }) => ({
  openDebit: sides(t.opening).debit,
  openCredit: sides(t.opening).credit,
  debit: t.debit,
  credit: t.credit,
  closeDebit: sides(t.closing).debit,
  closeCredit: sides(t.closing).credit,
});

/** Từng đối tượng: số dư đầu kỳ rồi các bút toán, số dư cộng dồn (dương là dư Nợ). */
export function ledgerGroups(
  ctx: DebtContext,
  entries: Entry[],
  row: (e: Entry, balance: number) => ReportRow['cells'],
  opening: (balance: number) => ReportRow['cells'],
  prepare: (moves: Entry[]) => Entry[],
  title: (partner: AccountObject) => string = partnerTitle,
): ReportGroup[] {
  const byPartner = groupBy(entries, (e) => e.partnerId);
  return ctx.partners.flatMap((partner) => {
    const parts = split(byPartner.get(partner.id) ?? [], ctx.params.from);
    if (!parts.opening && !parts.moves.length) return [];
    let balance = parts.opening;
    const rows: ReportRow[] = [{ id: `${partner.id}-open`, strong: true, cells: opening(balance) }];
    for (const entry of prepare(parts.moves)) {
      balance += net(entry);
      rows.push({ id: entry.id, doc: docOf(entry), cells: row(entry, balance) });
    }
    return [{ id: partner.id, title: title(partner), rows }];
  });
}

/* ---------- Tuổi nợ ---------- */

/** Hóa đơn còn nợ của từng đối tượng tại ngày `to`, đúng số của trang Công nợ. */
export async function openDocs(ctx: DebtContext, kind: DebtKind) {
  const rows = await debtsDb.list(kind, ctx.params.to);
  const docs = new Map<ID, DebtDoc[]>(rows.map((r) => [r.partnerId, r.docs.filter((d) => d.outstanding > 0)]));
  return ctx.partners.flatMap((partner) => {
    const own = docs.get(partner.id);
    return own?.length ? [{ partner, docs: own }] : [];
  });
}

export const bucketColumns = (prefix: string, labels: string[], group?: string) =>
  labels.map((label, i) => money(`${prefix}${i}`, label, { blankZero: true, width: 110, ...(group ? { group } : {}) }));
export const bucketCells = (prefix: string, values: number[]) => Object.fromEntries(values.map((v, i) => [`${prefix}${i}`, v]));

export const agingColumns = (ranges: number[]) => [
  money('total', 'Tổng nợ'),
  money('noDue', 'Không có hạn nợ', { blankZero: true }),
  ...bucketColumns('b', rangeLabels(ranges, 0), 'Nợ trước hạn'),
  money('beforeTotal', 'Tổng', { group: 'Nợ trước hạn', blankZero: true, width: 110 }),
  ...bucketColumns('o', rangeLabels(ranges, 1), 'Nợ quá hạn'),
  money('overdueTotal', 'Tổng', { group: 'Nợ quá hạn', blankZero: true, width: 110 }),
];
export function agingCells(docs: DebtDoc[], asOf: ISODate, ranges: number[]) {
  const { noDue, before, overdue } = debtAging(docs, asOf, ranges);
  const beforeTotal = sum(before, (v) => v);
  const overdueTotal = sum(overdue, (v) => v);
  return { total: noDue + beforeTotal + overdueTotal, noDue, ...bucketCells('b', before), beforeTotal, ...bucketCells('o', overdue), overdueTotal };
}

export const sheetPartner = (c: AccountObject): ReportCustomer => ({
  id: c.id,
  code: c.code,
  name: c.name,
  address: c.address,
  taxCode: c.taxCode,
  phone: c.phone,
  contactName: c.contactName,
});

export const PARTNER_CODE = (title: string) => col('code', title, { width: 130 });
