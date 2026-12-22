/**
 * Sổ cái dùng cho các báo cáo: mỗi bút toán là một dòng bảng `general_ledger`, số dư đầu kỳ từ `opening_balance`.
 * Loại chứng từ, diễn giải chung, số hóa đơn, tên đối tượng lấy từ chứng từ sinh ra bút toán.
 */
import { returnNumberOf, salesNumberOf, salesReturnNumberOf, type ID, type ISODate, type JournalType, type ReportRow } from '@foodland/shared';
import { data, openingStore, type GlRow } from './source';

/** Chứng từ sinh ra bút toán: sổ cái, sổ nhật ký lấy số chứng từ, diễn giải ở đây. */
export interface PostingSource {
  type: JournalType;
  docNo: string;
  docDate: ISODate;
  /** Diễn giải của bút toán (tên hàng, nội dung dòng). */
  description: string;
  /** Diễn giải chung của chứng từ, dùng khi cộng gộp bút toán. */
  reason: string;
  doc?: ReportRow['doc'];
  invoiceNo: string;
  /** Tên đối tượng trên chứng từ (khách hàng, nhà cung cấp, người nộp, người nhận). */
  partnerName: string;
  /** Mã mục thu/chi, mã thống kê. */
  cashItem: string;
  statCode: string;
  currency: string;
  /** Tỷ giá của chứng từ ngoại tệ; tiền Việt là 1. */
  exchangeRate: number;
  bankAccountId: ID;
}

export interface Posting {
  date: ISODate;
  debit: string;
  credit: string;
  amount: number;
  partnerId: ID;
  /** Mã đơn vị (viết hoa), lấy từ cột "Đơn vị" trên dòng chứng từ. */
  unit: string;
  /** Mã khoản mục chi phí trên dòng chứng từ. */
  expenseItem: string;
  work: WorkRefs;
  source: PostingSource;
}

/** Công trình, đơn đặt hàng, hợp đồng, đối tượng tập hợp chi phí ghi trên dòng chứng từ (gõ tay). */
export interface WorkRefs {
  project: string;
  order: string;
  contracts: string[];
  costObject: string;
}

/** Số dư đầu kỳ: Nợ dương, Có âm. */
interface Opening {
  account: string;
  amount: number;
  partnerId: ID;
}

export type Side = 'debit' | 'credit';

export const startsWithAny = (account: string, prefixes: string[]) => prefixes.some((p) => account.startsWith(p));
export const isCash = (account: string) => startsWithAny(account, ['111', '112', '113']);

/** Số dư, số phát sinh theo tài khoản (so theo đầu số tài khoản). */
export class Ledger {
  constructor(
    readonly opening: Opening[],
    readonly postings: Posting[],
  ) {}

  private index?: Map<string, { date: ISODate; partnerId: ID; side: Side; counter: string; amount: number }[]>;

  /** Bút toán xếp sẵn theo tài khoản: quét cả sổ cho từng tài khoản rất chậm khi sổ có hàng trăm nghìn dòng. */
  private linesOf(prefixes: string[]) {
    if (!this.index) {
      const index: NonNullable<Ledger['index']> = new Map();
      const add = (account: string, line: NonNullable<ReturnType<NonNullable<Ledger['index']>['get']>>[number]) => {
        const list = index.get(account);
        if (list) list.push(line);
        else index.set(account, [line]);
      };
      for (const p of this.postings) {
        add(p.debit, { date: p.date, partnerId: p.partnerId, side: 'debit', counter: p.credit, amount: p.amount });
        add(p.credit, { date: p.date, partnerId: p.partnerId, side: 'credit', counter: p.debit, amount: p.amount });
      }
      this.index = index;
    }
    return [...this.index].filter(([account]) => startsWithAny(account, prefixes));
  }

  /** Từng phần số dư (Nợ − Có) tại cuối ngày, gộp theo đối tượng hoặc theo tài khoản chi tiết. */
  private parts(prefixes: string[], asOf: ISODate, by: 'partner' | 'account'): number[] {
    const map = new Map<string, number>();
    const add = (account: string, partnerId: ID, value: number) => {
      if (!startsWithAny(account, prefixes)) return;
      const key = by === 'partner' ? partnerId : account;
      map.set(key, (map.get(key) ?? 0) + value);
    };
    // Số dư đầu kỳ là trạng thái ban đầu, kỳ nào cũng tính (giống sổ quỹ, sổ tiền gửi).
    for (const o of this.opening) add(o.account, o.partnerId, o.amount);
    for (const [account, lines] of this.linesOf(prefixes)) {
      for (const l of lines) if (l.date <= asOf) add(account, l.partnerId, l.side === 'debit' ? l.amount : -l.amount);
    }
    return [...map.values()].map(Math.round);
  }

  /** Số dư Nợ − Có tại cuối ngày. */
  net(prefixes: string[], asOf: ISODate): number {
    return this.parts(prefixes, asOf, 'account').reduce((sum, v) => sum + v, 0);
  }

  /** Tổng các đối tượng (hoặc tài khoản chi tiết) đang dư Nợ và đang dư Có. */
  sides(prefixes: string[], asOf: ISODate, by: 'partner' | 'account'): Record<Side, number> {
    const parts = this.parts(prefixes, asOf, by);
    return {
      debit: parts.reduce((sum, v) => sum + Math.max(v, 0), 0),
      credit: parts.reduce((sum, v) => sum + Math.max(-v, 0), 0),
    };
  }

  /** Số phát sinh một bên trong kỳ; `counter` thì chỉ tính bút toán có tài khoản đối ứng thuộc nhóm đó. */
  turnover(prefixes: string[], side: Side, from: ISODate, to: ISODate, counter?: string[]): number {
    let sum = 0;
    for (const [, lines] of this.linesOf(prefixes)) {
      for (const l of lines) if (l.side === side && l.date >= from && l.date <= to && (!counter || startsWithAny(l.counter, counter))) sum += l.amount;
    }
    return Math.round(sum);
  }

  /** Lãi (lỗ) của các tài khoản doanh thu, chi phí (loại 5 đến 8) trong kỳ. */
  profit(from: ISODate, to: ISODate, prefixes = ['5', '6', '7', '8']): number {
    return this.turnover(prefixes, 'credit', from, to) - this.turnover(prefixes, 'debit', from, to);
  }

  /** Số dư đầu kỳ nhập vào có cân không (0 = cân). */
  openingGap(): number {
    return Math.round(this.opening.reduce((sum, o) => sum + o.amount, 0));
  }
}

/** Giá vốn một đơn vị của lô: giá nhập đã lưu là giá chưa thuế (gồm phí vận chuyển, chi phí mua). */

const COST = ['632'];
const STOCK = ['15'];

export async function generalLedger(): Promise<Ledger> {
  const d = data();
  const byId = <T extends { id: ID }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const sales = byId(d.salesVouchers);
  const salesReturns = byId(d.salesReturns);
  const purchases = byId(d.purchaseVouchers);
  const purchaseReturns = byId(d.purchaseReturns);
  const cash = byId(d.cashVouchers);
  const transfers = byId(d.bankTransfers);
  const receipts = byId(d.receipts);
  const issues = byId(d.issueDocs);
  const stockTransfers = byId(d.transfers);
  const nettings = byId(d.nettings);
  const costVouchers = byId(d.costVouchers);
  const partners = byId(d.objects);
  const items = byId(d.items);

  type Head = Pick<PostingSource, 'type' | 'reason'> & Partial<PostingSource>;
  /** Thông tin chung của chứng từ sinh ra dòng sổ cái. */
  const headOf = (g: GlRow): Head => {
    const stockCost = (debit: string[], credit: string[]) => startsWithAny(g.debit, debit) && startsWithAny(g.credit, credit);
    switch (g.refType) {
      case 'SALES_VOUCHER': {
        const v = sales.get(g.refId);
        if (!v) break;
        const doc = { kind: 'salesVoucher' as const, id: v.id };
        const type: JournalType = stockCost(COST, STOCK) ? 'PXK' : v.isPaid ? (v.paymentMethod === 'cash' ? 'PT' : 'GBC') : 'BHCTT';
        return { type, doc, invoiceNo: v.invoiceNo, partnerName: v.customerName, cashItem: v.isPaid ? '100' : '', reason: (v.isPaid ? v.payReason : '') || v.description || `Bán hàng ${v.customerName}` };
      }
      case 'SALES_RETURN': {
        const r = salesReturns.get(g.refId);
        if (!r) break;
        const type: JournalType = stockCost(STOCK, COST) ? 'PNK' : r.settlement === 'offsetDebt' ? 'HBBTL' : 'PC';
        return { type, docNo: salesReturnNumberOf(r), doc: { kind: 'salesReturn', id: r.id }, partnerName: r.customerName, reason: r.description || `Hàng bán bị trả lại ${r.customerName}` };
      }
      case 'PURCHASE_VOUCHER': {
        const v = purchases.get(g.refId);
        if (!v) break;
        const type: JournalType = v.isPaid ? (v.paymentMethod === 'cash' ? 'PC' : 'GBN') : 'MHCTT';
        return { type, doc: { kind: 'purchaseVoucher', id: v.id }, invoiceNo: v.invoiceNo, partnerName: v.supplierName, cashItem: v.isPaid ? '200' : '', reason: (v.isPaid ? v.payReason : '') || v.description || `Mua hàng của ${v.supplierName}` };
      }
      case 'PURCHASE_RETURN': {
        const r = purchaseReturns.get(g.refId);
        if (!r) break;
        const type: JournalType = stockCost(COST, STOCK) ? 'PXK' : r.settlement === 'offsetDebt' ? 'TLHM' : 'PT';
        return { type, docNo: returnNumberOf(r), doc: { kind: 'purchaseReturn', id: r.id }, invoiceNo: r.invoiceNo, partnerName: r.supplierName, reason: r.description || `Trả lại hàng mua ${r.supplierName}` };
      }
      case 'CASH_VOUCHER': {
        const t = transfers.get(g.refId);
        if (t) return { type: 'CTNB', doc: { kind: 'bankTransfer', id: t.id }, reason: t.reason };
        const v = cash.get(g.refId);
        if (!v) break;
        const receipt = v.kind === 'receipt';
        const type: JournalType = v.method === 'bank' ? (receipt ? 'GBC' : 'GBN') : receipt ? 'PT' : 'PC';
        return { type, doc: { kind: 'cashVoucher', id: v.id, cash: { kind: v.kind, method: v.method } }, partnerName: v.partnerName, exchangeRate: v.exchangeRate || 1, bankAccountId: v.bankAccountId ?? '', reason: v.reasonText };
      }
      case 'DEBT_NETTING': {
        const n = nettings.get(g.refId);
        return { type: 'BTCN', partnerName: n?.partnerName, reason: n?.description ?? g.description };
      }
      case 'TOOL_ALLOCATION': {
        const v = costVouchers.get(g.refId);
        return { type: 'PBCC', reason: v?.description ?? g.description };
      }
      case 'STOCK_RECEIPT': {
        const r = receipts.get(g.refId);
        return { type: 'PNK', doc: { kind: 'stockReceipt', id: g.refId }, partnerName: r?.objectName ?? '', reason: r?.description ?? g.description };
      }
      case 'STOCK_ISSUE': {
        const issue = issues.get(g.refId);
        const transfer = stockTransfers.get(g.refId);
        const doc: ReportRow['doc'] = transfer ? { kind: 'stockTransfer', id: g.refId } : { kind: 'stockIssue', id: g.refId };
        return { type: 'PXK', doc, partnerName: issue?.objectName ?? '', reason: transfer?.description || issue?.reason || g.description };
      }
    }
    return { type: startsWithAny(g.debit, ['111']) ? 'PT' : 'PC', reason: g.description };
  };

  const postings: Posting[] = d.gl.map((g) => {
    const head = headOf(g);
    const partnerName = head.partnerName || (g.partnerId ? (partners.get(g.partnerId)?.name ?? '') : '');
    return {
      date: g.date,
      debit: g.debit,
      credit: g.credit,
      amount: g.amount,
      partnerId: g.partnerId ?? '',
      unit: g.unit.trim().toUpperCase(),
      expenseItem: g.expenseItem,
      work: { project: g.project, order: g.salesOrderNo, contracts: [g.salesContract, g.purchaseContract].filter(Boolean), costObject: g.costObject },
      source: {
        docNo: g.docNo,
        docDate: g.docDate,
        invoiceNo: '',
        currency: g.currency,
        exchangeRate: 1,
        bankAccountId: '',
        ...head,
        description: g.description || head.reason,
        partnerName,
        cashItem: g.cashItem || head.cashItem || '',
        statCode: g.statCode,
      } as PostingSource,
    };
  });

  const opening: Opening[] = [
    ...openingStore.accounts.map((o) => ({ account: o.accountNo, amount: o.debit - o.credit, partnerId: '' })),
    ...openingStore.banks.map((o) => ({ account: o.accountNo, amount: o.debit - o.credit, partnerId: '' })),
    ...openingStore.partners.map((o) => ({ account: o.accountNo, amount: o.debit - o.credit, partnerId: o.partnerId })),
  ];
  // [GIẢ ĐỊNH] Tồn đầu kỳ nhập theo lô không có bút toán: cộng vào số dư đầu kỳ của TK kho, trừ khi TK đó đã nhập số dư tay.
  const entered = new Set(opening.map((o) => o.account));
  const stockOpening = new Map<string, number>();
  for (const s of d.stockRecords) {
    if (s.refType !== 'STOCK_RECEIPT' || s.docKind !== 0) continue;
    const account = items.get(s.itemId)?.inventoryAccount || '156';
    stockOpening.set(account, (stockOpening.get(account) ?? 0) + s.inValue - s.inVat);
  }
  for (const [account, value] of stockOpening) if (!entered.has(account)) opening.push({ account, amount: Math.round(value), partnerId: '' });

  return new Ledger(opening, postings);
}
