/**
 * Sổ cái dùng cho Báo cáo tài chính: mỗi bút toán Nợ/Có dựng từ chứng từ (mua, bán, trả lại, kho, thu chi, chuyển
 * tiền, phân bổ CCDC) và số dư đầu kỳ. Backend thật lấy thẳng từ bảng sổ cái.
 *
 * [GIẢ ĐỊNH] Thuế GTGT được khấu trừ nên hàng trong kho và giá vốn ghi theo giá chưa thuế (gồm phí vận chuyển);
 * phí vận chuyển trả riêng cho bên vận chuyển ghi Có 3388. Phần mềm không lập chứng từ kết chuyển.
 */
import { cashAccountOf, costJournal, returnNumberOf, salesNumberOf, salesReturnNumberOf, type ID, type ISODate, type JournalType, type ReportRow } from '@foodland/shared';
import { bankTransferStore } from './bankTransfersDb';
import { cashStore } from './cashStore';
import { debtOffsetStore } from './debtOffsetStore';
import { inventoryDb } from './inventoryDb';
import { itemsDb } from './itemsDb';
import { openingStore } from './openingStore';
import { lotCost } from './purchaseCost';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { receiptStore } from './receiptStore';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';
import { stockIssueStore } from './stockIssueStore';
import { stockMovements } from './stockLedger';
import { toolStore } from './toolStore';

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

type WorkFields = Partial<Record<'project' | 'salesOrder' | 'salesContract' | 'purchaseContract' | 'costObject', string>>;
/** Dòng nào không có ô tương ứng (ví dụ phiếu xuất kho) thì để trống. */
const refsOf = (source: object): WorkRefs => {
  const line = source as WorkFields;
  return {
    project: line.project?.trim() ?? '',
    order: line.salesOrder?.trim() ?? '',
    contracts: [line.salesContract, line.purchaseContract].map((c) => c?.trim() ?? '').filter(Boolean),
    costObject: line.costObject?.trim() ?? '',
  };
};

/** Thông tin riêng của một dòng hạch toán. */
type LineMeta = { partnerId?: ID; partnerName?: string; unit?: string; expenseItem?: string; statCode?: string; description?: string; work?: WorkRefs };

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
    for (const p of this.postings) {
      if (p.date > asOf) continue;
      add(p.debit, p.partnerId, p.amount);
      add(p.credit, p.partnerId, -p.amount);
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
    const other = side === 'debit' ? 'credit' : 'debit';
    return Math.round(
      this.postings.reduce(
        (sum, p) =>
          p.date >= from && p.date <= to && startsWithAny(p[side], prefixes) && (!counter || startsWithAny(p[other], counter)) ? sum + p.amount : sum,
        0,
      ),
    );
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

/** Đơn giá chưa thuế của lô: số dư đầu kỳ lấy đơn giá, hàng mua trừ thuế không được khấu trừ trong giá nhập. */
export function lotPriceExTax(lot: Parameters<typeof lotCost>[0], vatRate: number): number {
  if (lot.opening) return lot.unitCost;
  const cost = lotCost(lot);
  return cost ? lot.unitCost - cost.costTax : lot.unitCost / (1 + vatRate / 100);
}

export async function generalLedger(): Promise<Ledger> {
  const opening: Opening[] = [
    ...openingStore.accounts.map((o) => ({ account: o.accountNo, amount: o.debit - o.credit, partnerId: '' })),
    ...openingStore.banks.map((o) => ({ account: o.accountNo, amount: o.debit - o.credit, partnerId: '' })),
    ...openingStore.partners.map((o) => ({ account: o.accountNo, amount: o.debit - o.credit, partnerId: o.partnerId })),
  ];
  const postings: Posting[] = [];
  type Head = Pick<PostingSource, 'type' | 'docNo' | 'docDate' | 'reason'> & Partial<PostingSource>;
  const source = (head: Head): PostingSource => ({ description: head.reason, invoiceNo: '', partnerName: '', cashItem: '', statCode: '', currency: 'VND', exchangeRate: 1, bankAccountId: '', ...head });
  const post = (from: PostingSource, date: ISODate, debit: string, credit: string, amount: number, line: LineMeta = {}) => {
    if (!amount) return;
    const meta = {
      date,
      partnerId: line.partnerId ?? '',
      unit: (line.unit ?? '').trim().toUpperCase(),
      expenseItem: line.expenseItem ?? '',
      work: line.work ?? refsOf({}),
      source: {
        ...from,
        partnerName: line.partnerName || from.partnerName,
        statCode: line.statCode ?? from.statCode,
        description: line.description || from.description,
      },
    };
    postings.push(amount > 0 ? { ...meta, debit, credit, amount } : { ...meta, debit: credit, credit: debit, amount: -amount });
  };
  const money = (method: string) => cashAccountOf(method === 'cash' ? 'cash' : 'bank');

  /* ---------- Bán hàng ---------- */
  const customerOfVoucher = new Map<ID, ID>();
  for (const v of salesStore.vouchers) {
    customerOfVoucher.set(v.id, v.customerId);
    const settle = v.isPaid ? money(v.paymentMethod) : '131';
    const from = source({
      type: v.isPaid ? (v.paymentMethod === 'cash' ? 'PT' : 'GBC') : 'BHCTT',
      docNo: salesNumberOf(v),
      docDate: v.voucherDate,
      reason: (v.isPaid ? v.payReason : '') || v.description || `Bán hàng ${v.customerName}`,
      doc: { kind: 'salesVoucher', id: v.id },
      invoiceNo: v.invoiceNo,
      partnerName: v.customerName,
      // Cùng mục với báo cáo "Dòng tiền".
      cashItem: v.isPaid ? '100' : '',
    });
    for (const l of v.lines) {
      const revenue = l.revenueAccount || '5111';
      const line = { partnerId: v.customerId, unit: l.department, statCode: l.statCode, work: refsOf(l) };
      post(from, v.postingDate, settle, revenue, l.amount, { ...line, description: l.itemName });
      post(from, v.postingDate, l.discountAccount || '5211', settle, l.discountAmount, { ...line, description: `Chiết khấu - ${l.itemName}` });
      post(from, v.postingDate, settle, l.vatAccount || '33311', l.vatAmount, { ...line, description: `Thuế GTGT - ${l.itemName}` });
      post(from, v.postingDate, revenue, l.exportTaxAccount || '3333', l.exportTaxAmount, { ...line, description: `Thuế xuất khẩu - ${l.itemName}` });
    }
  }
  for (const r of salesReturnStore.returns) {
    const offset = r.settlement === 'offsetDebt';
    const settle = offset ? '131' : cashAccountOf('cash');
    const from = source({
      type: offset ? 'HBBTL' : 'PC',
      docNo: salesReturnNumberOf(r),
      docDate: r.voucherDate,
      reason: r.description || `Hàng bán bị trả lại ${r.customerName}`,
      doc: { kind: 'salesReturn', id: r.id },
      partnerName: r.customerName,
    });
    for (const l of r.lines) {
      const line = { partnerId: r.customerId, unit: l.department, statCode: l.statCode, work: refsOf(l) };
      post(from, r.postingDate, l.returnAccount || '5212', settle, l.amount, { ...line, description: l.itemName });
      post(from, r.postingDate, settle, l.discountAccount || '5211', l.discountAmount, { ...line, description: `Chiết khấu - ${l.itemName}` });
      post(from, r.postingDate, l.vatAccount || '33311', settle, l.vatAmount, { ...line, description: `Thuế GTGT - ${l.itemName}` });
    }
  }

  /* ---------- Mua hàng ---------- */
  const supplierOfVoucher = new Map<ID, ID>();
  for (const v of purchaseStore.vouchers) {
    supplierOfVoucher.set(v.id, v.supplierId);
    const settle = v.isPaid ? money(v.paymentMethod) : '331';
    const date = v.isPaid ? v.cashPostingDate : v.postingDate;
    const head = { doc: { kind: 'purchaseVoucher' as const, id: v.id }, invoiceNo: v.invoiceNo, partnerName: v.supplierName };
    const owed = source({ ...head, type: 'MHCTT', docNo: v.voucherNo, docDate: v.voucherDate, reason: v.description || `Mua hàng của ${v.supplierName}` });
    const paid = v.isPaid
      ? source({ ...head, type: v.paymentMethod === 'cash' ? 'PC' : 'GBN', docNo: v.cashNo, docDate: v.cashDate, reason: v.payReason || owed.reason, cashItem: '200' })
      : owed;
    for (const l of v.lines) {
      const goods = l.debitAccount || '1561';
      const line = { partnerId: v.supplierId, unit: l.department, expenseItem: l.expenseItem, statCode: l.statCode, work: refsOf(l) };
      post(paid, date, goods, settle, l.amount - l.discountAmount, { ...line, description: l.itemName });
      post(paid, date, l.vatAccount || '1331', settle, l.vatAmount, { ...line, description: `Thuế GTGT - ${l.itemName}` });
    }
    // Phí vận chuyển của cả chứng từ: Nợ 1562, rồi cùng chi phí mua hàng của tab Chi phí (đã Nợ 1562 ở chứng từ chi phí)
    // chia cho hàng để vào giá vốn (Nợ TK kho / Có 1562).
    const toSupplier = v.shippingPayee === 'supplier';
    post(toSupplier ? paid : owed, v.postingDate, '1562', toSupplier ? settle : '3388', v.shippingFee || 0, { partnerId: v.supplierId, description: 'Phí vận chuyển' });
    for (const l of v.lines) {
      const line = { partnerId: v.supplierId, unit: l.department, expenseItem: l.expenseItem, statCode: l.statCode, work: refsOf(l) };
      post(owed, v.postingDate, l.debitAccount || '1561', '1562', (l.shippingAmount || 0) + (l.costAmount || 0), { ...line, description: `Phân bổ chi phí mua hàng - ${l.itemName}` });
    }
  }
  for (const r of purchaseReturnStore.returns) {
    const offset = r.settlement === 'offsetDebt';
    const settle = offset ? '331' : cashAccountOf('cash');
    const from = source({
      type: offset ? 'TLHM' : 'PT',
      docNo: returnNumberOf(r),
      docDate: r.voucherDate,
      reason: r.description || `Trả lại hàng mua ${r.supplierName}`,
      doc: { kind: 'purchaseReturn', id: r.id },
      invoiceNo: r.invoiceNo,
      partnerName: r.supplierName,
    });
    for (const l of r.lines) {
      const line = { partnerId: r.supplierId, unit: l.department, expenseItem: l.expenseItem, statCode: l.statCode, work: refsOf(l) };
      post(from, r.postingDate, settle, l.creditAccount || '1561', l.amount, { ...line, description: l.itemName });
      post(from, r.postingDate, settle, l.vatAccount || '1331', l.vatAmount, { ...line, description: `Thuế GTGT - ${l.itemName}` });
    }
  }

  /* ---------- Thu, chi, chuyển tiền ---------- */
  for (const v of cashStore.vouchers) {
    const receipt = v.kind === 'receipt';
    const from = source({
      type: v.method === 'bank' ? (receipt ? 'GBC' : 'GBN') : receipt ? 'PT' : 'PC',
      docNo: v.voucherNo,
      docDate: v.voucherDate,
      reason: v.reasonText,
      doc: { kind: 'cashVoucher', id: v.id, cash: { kind: v.kind, method: v.method } },
      partnerName: v.partnerName,
      currency: v.currencyCode,
      exchangeRate: v.exchangeRate || 1,
      bankAccountId: v.bankAccountId ?? '',
    });
    for (const l of v.lines) {
      post({ ...from, cashItem: l.incomeExpenseItem }, v.postingDate, l.debitAccount, l.creditAccount, l.amount, {
        partnerId: l.partnerId ?? v.partnerId ?? '',
        partnerName: l.partnerName,
        unit: l.department,
        statCode: l.statCode,
        description: l.description,
        work: refsOf(l),
      });
    }
    const discount = { ...from, description: 'Chiết khấu thanh toán' };
    for (const s of v.settlements) {
      if (receipt) post(discount, v.postingDate, '635', '131', s.discount, { partnerId: customerOfVoucher.get(s.docId) ?? v.partnerId ?? '' });
      else post(discount, v.postingDate, '331', '515', s.discount, { partnerId: supplierOfVoucher.get(s.docId) ?? v.partnerId ?? '' });
    }
  }
  for (const t of bankTransferStore.transfers) {
    const from = source({ type: 'CTNB', docNo: t.transferNo, docDate: t.voucherDate, reason: t.reason, doc: { kind: 'bankTransfer', id: t.id }, currency: t.currencyCode });
    for (const l of t.lines) post(from, t.postingDate, l.debitAccount, l.creditAccount, l.amount, { description: l.description, work: refsOf(l) });
  }

  // Bù trừ công nợ: cấn nợ phải thu với nợ phải trả của cùng đối tượng.
  for (const n of debtOffsetStore.nettings) {
    const from = source({ type: 'BTCN', docNo: n.voucherNo, docDate: n.date, reason: n.description, partnerName: n.partnerName });
    post(from, n.date, '331', '131', n.amount, { partnerId: n.partnerId });
  }

  /* ---------- Kho ---------- */
  const items = new Map((await itemsDb.list()).map((i) => [i.id, i]));
  const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
  /** Đơn giá chưa thuế của lô. */
  const priceOf = (lotId: ID | null) => {
    const lot = lotId ? lots.get(lotId) : undefined;
    return lot ? lotPriceExTax(lot, items.get(lot.itemId)?.vatRate ?? 0) : 0;
  };
  const issueDocs = new Map(stockIssueStore.docs.map((d) => [d.id, d]));
  const sales = new Map(salesStore.vouchers.map((v) => [v.id, v]));
  const salesReturns = new Map(salesReturnStore.returns.map((r) => [r.id, r]));
  const receipts = new Map(receiptStore.receipts.map((r) => [r.id, r]));
  const purchaseReturns = new Map(purchaseReturnStore.returns.map((r) => [r.id, r]));
  /** Đối tượng của chứng từ sinh ra dòng sổ kho. */
  const partnerOf = (doc: NonNullable<ReportRow['doc']>): string => {
    if (doc.kind === 'stockSales') return sales.get(doc.id)?.customerName ?? '';
    if (doc.kind === 'salesReturn') return salesReturns.get(doc.id)?.customerName ?? '';
    if (doc.kind === 'purchaseReturn') return purchaseReturns.get(doc.id)?.supplierName ?? '';
    if (doc.kind === 'stockReceipt') return receipts.get(doc.id)?.objectName ?? '';
    return doc.kind === 'stockIssue' ? (issueDocs.get(doc.id)?.objectName ?? '') : '';
  };
  const isGoods = (line: { itemId: ID }) => items.get(line.itemId)?.type !== 'service';
  /** Đơn vị, khoản mục, mã thống kê của dòng chứng từ sinh ra một dòng sổ kho (mã kết thúc bằng thứ tự dòng). */
  const lineOf = (movementId: string, doc: NonNullable<ReportRow['doc']>): LineMeta => {
    // Dòng dịch vụ không nhập, xuất kho nên bỏ ra trước khi đếm thứ tự.
    const lines =
      doc.kind === 'stockSales'
        ? sales.get(doc.id)?.lines.filter(isGoods)
        : doc.kind === 'salesReturn'
          ? salesReturns.get(doc.id)?.lines.filter(isGoods)
          : doc.kind === 'stockReceipt'
            ? receipts.get(doc.id)?.lines
            : doc.kind === 'stockIssue'
              ? issueDocs.get(doc.id)?.lines
              : undefined;
    const line = lines?.[Number(movementId.slice(movementId.lastIndexOf('-') + 1))];
    if (!line) return {};
    return { unit: line.department, statCode: line.statCode, expenseItem: 'expenseItem' in line ? line.expenseItem : undefined, work: refsOf(line) };
  };
  const stockOpening = new Map<string, number>();
  const returnedCost = new Map<ID, { date: ISODate; account: string; value: number; from: PostingSource }>();
  for (const m of await stockMovements()) {
    const account = items.get(m.itemId)?.inventoryAccount || '1561';
    const quantity = m.inQuantity - m.outQuantity;
    // Tồn đầu kỳ, và lô, dòng xuất mẫu không có chứng từ (chỉ có ở dữ liệu giả).
    if (m.type === 'opening' || !m.doc) {
      const value = m.type === 'opening' ? m.inValue : quantity * priceOf(m.lotId);
      stockOpening.set(account, (stockOpening.get(account) ?? 0) + value);
      continue;
    }
    const value = Math.round(Math.abs(quantity) * priceOf(m.lotId));
    const from = source({
      type: quantity > 0 ? 'PNK' : 'PXK',
      docNo: m.docNo,
      docDate: m.voucherDate,
      reason: m.description,
      description: items.get(m.itemId)?.name ?? m.description,
      doc: m.doc,
      partnerName: partnerOf(m.doc),
    });
    const line = lineOf(m.id, m.doc);
    if (m.type === 'sale') post(from, m.date, '632', account, value, line);
    else if (m.doc.kind === 'stockIssue') post(from, m.date, m.account || '642', account, value, line);
    // Nhập kho khác lấy đúng đơn giá đã gõ trên phiếu.
    else if (m.doc.kind === 'stockReceipt') post(from, m.date, account, m.account || '3381', Math.round(m.inValue), line);
    else if (m.doc.kind === 'salesReturn') post(from, m.date, account, '632', value, line);
    else if (m.doc.kind === 'purchaseReturn') {
      const total = returnedCost.get(m.doc.id) ?? { date: m.date, account, value: 0, from: { ...from, description: from.reason } };
      returnedCost.set(m.doc.id, { ...total, value: total.value + value });
    }
  }
  // Hàng trả lại nhà cung cấp theo giá khác giá lô: phần lệch vào giá vốn để TK kho khớp tồn.
  for (const [id, cost] of returnedCost) {
    const credited = purchaseReturnStore.returns.find((r) => r.id === id)?.lines.reduce((sum, l) => sum + l.amount, 0) ?? cost.value;
    post(cost.from, cost.date, '632', cost.account, cost.value - credited);
  }
  for (const [account, value] of stockOpening) opening.push({ account, amount: Math.round(value), partnerId: '' });

  /* ---------- Phân bổ công cụ dụng cụ ---------- */
  for (const v of toolStore.costVouchers) {
    const from = source({ type: 'PBCC', docNo: v.voucherNo, docDate: v.voucherDate, reason: v.description });
    for (const l of costJournal(v)) post(from, v.postingDate, l.debitAccount, l.creditAccount, l.amount, { unit: l.departmentCode, expenseItem: l.expenseItem, statCode: l.statCode });
  }

  return new Ledger(opening, postings);
}
