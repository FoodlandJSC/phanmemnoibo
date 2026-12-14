import {
  cashAccountOf,
  cashTotalOf,
  computeReturnTotals,
  computeSalesTotals,
  computeSalesReturnTotals,
  computeVoucherTotals,
  createEmptyCashLine,
  cashDocLabel,
  emptyCashVoucherExtras,
  BANK_PAY_PREFIX,
  bankTransferTotalOf,
  type BankPayMethod,
  returnNumberOf,
  salesNumberOf,
  salesReturnNumberOf,
  uid,
  type CashKind,
  type CashListParams,
  type CashLiability,
  type ImportTaxDoc,
  type CashListRow,
  type CashMethod,
  type LiabilityKind,
  type CashSettlement,
  type CashVoucher,
  type CashVoucherInput,
  type SettleDoc,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { bankAccountNumberOf } from './bankAccountsDb';
import { bankTransferStore } from './bankTransfersDb';
import { cashCountStore } from './cashCountStore';
import { cashNumbersOf, cashStore } from './cashStore';
import { clone, delay } from './delay';
import { debtsDb } from './debtsDb';
import { nextNumber } from './numbering';
import { openingBankBalance, openingCashBalance } from './openingStore';
import { purchaseReturnStore } from './purchaseReturnStore';
import { purchaseStore } from './purchaseStore';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';

/**
 * Mô phỏng backend của Quỹ → Thu/chi tiền. Phiếu thu, phiếu chi lập ở đây cùng các phiếu sinh kèm từ chứng từ
 * bán (thu tiền ngay), mua (thanh toán ngay), hàng bán, mua bị trả lại (tiền mặt) làm thành sổ quỹ.
 * Tồn quỹ = số dư đầu kỳ (TK 111) + thu − chi.
 */
function find(id: string): CashVoucher {
  const found = cashStore.vouchers.find((v) => v.id === id);
  if (!found) throw new Error('Không tìm thấy phiếu.');
  return found;
}

const others = (exceptId?: string) => cashStore.vouchers.filter((v) => v.id !== exceptId);

/** Số PT, PC dùng chung với chứng từ bán, mua, hàng trả lại. */
function usedNumbers(kind: CashKind, exceptId?: string): string[] {
  const own = others(exceptId).map((v) => v.voucherNo);
  return kind === 'receipt'
    ? [...own, ...salesStore.vouchers.map((v) => v.cashNo), ...purchaseReturnStore.returns.map((r) => r.cashNo)]
    : [...own, ...purchaseStore.vouchers.map((v) => v.cashNo), ...salesReturnStore.returns.map((r) => r.cashNo)];
}

async function assertValid(input: CashVoucherInput, exceptId?: string) {
  const no = input.voucherNo.trim();
  if (!no) throw new Error('Nhập số chứng từ.');
  if (usedNumbers(input.kind, exceptId).some((n) => n.toLowerCase() === no.toLowerCase())) {
    throw new Error(`Số chứng từ "${no}" đã tồn tại.`);
  }
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');
  if (input.lines.length === 0) throw new Error('Phiếu cần có ít nhất một dòng hạch toán.');
  for (const line of input.lines) {
    if (!line.debitAccount || !line.creditAccount) throw new Error('Mọi dòng phải có TK Nợ và TK Có.');
    if (!(Number(line.amount) > 0)) throw new Error('Số tiền của các dòng phải lớn hơn 0.');
  }
  // Phần trừ vào hóa đơn không vượt số còn nợ (không tính chính phiếu này).
  if (input.settlements.length > 0) {
    const kept = cashStore.vouchers;
    if (exceptId) cashStore.vouchers = others(exceptId);
    try {
      const debts = await debtsDb.list(input.kind === 'receipt' ? 'receivable' : 'payable', input.postingDate);
      const docs = new Map(debts.flatMap((d) => d.docs).map((d) => [d.docId, d]));
      for (const s of input.settlements) {
        const left = docs.get(s.docId)?.outstanding ?? 0;
        if (s.amount + s.discount > left) throw new Error(`Hóa đơn ${docs.get(s.docId)?.voucherNo ?? ''} chỉ còn nợ ${left}.`);
      }
    } finally {
      cashStore.vouchers = kept;
    }
  }
}

function save(id: string, input: CashVoucherInput): CashVoucher {
  const voucher: CashVoucher = { ...input, id, voucherNo: input.voucherNo.trim() };
  cashStore.vouchers = [voucher, ...others(id)];
  return clone(voucher);
}

const asRow = (v: CashVoucher): CashListRow => ({
  id: v.id,
  source: 'cash',
  kind: v.kind,
  method: v.method,
  docLabel: cashDocLabel(v.kind, v.method, v.bankPayMethod),
  bankAccountId: v.bankAccountId,
  bankAccountNo: bankAccountNumberOf(v.bankAccountId),
  postingDate: v.postingDate,
  voucherDate: v.voucherDate,
  voucherNo: v.voucherNo,
  partnerName: v.partnerName,
  description: v.lines[0]?.description ?? v.reasonText,
  amount: cashTotalOf(v.lines),
  reasonLabel: v.reasonText,
  lines: v.lines.map((l) => ({ id: l.id, description: l.description, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amount: l.amount, partnerCode: l.partnerCode, partnerName: l.partnerName })),
});

const generated = (
  id: string,
  source: CashListRow['source'],
  kind: CashKind,
  method: CashMethod,
  voucherNo: string,
  postingDate: string,
  voucherDate: string,
  partnerName: string,
  description: string,
  amount: number,
  reasonLabel: string,
  /** TK đối ứng: 131 với chứng từ bán, 331 với chứng từ mua. */
  counterAccount: string = '131',
): CashListRow => ({
  id,
  source,
  kind,
  method,
  docLabel: cashDocLabel(kind, method),
  bankAccountId: null,
  bankAccountNo: '',
  postingDate,
  voucherDate,
  voucherNo,
  partnerName,
  description,
  amount,
  reasonLabel,
  lines: [
    {
      id: `${id}-line`,
      description,
      debitAccount: kind === 'receipt' ? cashAccountOf(method) : counterAccount,
      creditAccount: kind === 'receipt' ? counterAccount : cashAccountOf(method),
      amount,
      partnerCode: '',
      partnerName,
    },
  ],
});

/** Phiếu sinh kèm từ các chứng từ khác (chỉ xem ở đây, sửa ở chứng từ gốc). */
function generatedRows(): CashListRow[] {
  return [
    ...salesStore.vouchers
      .filter((v) => v.isPaid)
      .map((v) => generated(v.id, 'salesVoucher', 'receipt', v.paymentMethod === 'cash' ? 'cash' : 'bank', v.cashNo, v.postingDate, v.voucherDate, v.customerName, `Thu tiền bán hàng ${salesNumberOf(v)}`, computeSalesTotals(v.lines).payableAmount, 'Thu tiền bán hàng')),
    ...purchaseStore.vouchers
      .filter((v) => v.isPaid)
      .map((v) => generated(v.id, 'purchaseVoucher', 'payment', v.paymentMethod === 'cash' ? 'cash' : 'bank', v.cashNo, v.cashPostingDate, v.cashDate, v.supplierName, v.payReason || `Chi tiền mua hàng ${v.voucherNo}`, computeVoucherTotals(v.lines, v.shippingPayee, v.shippingFee).payableAmount, 'Chi tiền mua hàng', '331')),
    ...salesReturnStore.returns
      .filter((r) => r.settlement === 'cash')
      .map((r) => generated(r.id, 'salesReturn', 'payment', 'cash', r.cashNo, r.postingDate, r.voucherDate, r.customerName, r.description || `Trả lại tiền hàng bán ${salesReturnNumberOf(r)}`, computeSalesReturnTotals(r.lines).payableAmount, 'Trả lại tiền khách hàng')),
    ...purchaseReturnStore.returns
      .filter((r) => r.settlement === 'cash')
      .map((r) => generated(r.id, 'purchaseReturn', 'receipt', 'cash', r.cashNo, r.postingDate, r.voucherDate, r.supplierName, r.cashReason || `Nhận lại tiền hàng mua ${returnNumberOf(r)}`, computeReturnTotals(r.lines).payableAmount, 'Nhận lại tiền nhà cung cấp', '331')),
  ];
}

/** Chuyển tiền nội bộ: một dòng ở danh sách tiền gửi, theo tài khoản đi; không tính vào tổng thu, chi. */
const transferRows = (): CashListRow[] =>
  bankTransferStore.transfers.map((t) => ({
    id: t.id,
    source: 'bankTransfer',
    kind: 'payment',
    method: 'bank',
    docLabel: 'Chuyển tiền nội bộ',
    bankAccountId: t.fromAccountId,
    toBankAccountId: t.toAccountId,
    bankAccountNo: bankAccountNumberOf(t.fromAccountId),
    postingDate: t.postingDate,
    voucherDate: t.voucherDate,
    voucherNo: t.transferNo,
    partnerName: '',
    description: t.lines[0]?.description || t.reason,
    amount: bankTransferTotalOf(t.lines),
    reasonLabel: t.reason,
    lines: t.lines.map((l) => ({ id: l.id, description: l.description, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amount: l.amount, partnerCode: '', partnerName: '' })),
  }));

const allRows = () => [...cashStore.vouchers.map(asRow), ...generatedRows(), ...transferRows()];

export interface SettleItem {
  doc: SettleDoc;
  amount: number;
  discount: number;
}

export const cashDb = {
  hasPartner: (partnerId: string) => cashStore.vouchers.some((v) => v.partnerId === partnerId || v.lines.some((l) => l.partnerId === partnerId)),

  async list(params: CashListParams): Promise<CashListRow[]> {
    await delay();
    return clone(
      allRows()
        .filter((r) => r.method === params.method && r.postingDate >= params.from && r.postingDate <= params.to)
        .filter((r) => !params.bankAccountId || r.bankAccountId === params.bankAccountId || r.toBankAccountId === params.bankAccountId)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo)),
    );
  },

  /** Tồn quỹ đến hết ngày `asOf` (mặc định hôm nay), gồm số dư đầu kỳ. */
  async balance(method: CashMethod, asOf?: string, bankAccountId?: string | null): Promise<number> {
    await delay(40);
    const until = asOf ?? dayjs().format(ISO_DATE);
    const base = method === 'cash' ? openingCashBalance() : openingBankBalance(bankAccountId);
    const moved = allRows()
      .filter((r) => r.method === method && r.postingDate <= until && r.source !== 'bankTransfer' && (!bankAccountId || r.bankAccountId === bankAccountId))
      .reduce((sum, r) => sum + (r.kind === 'receipt' ? r.amount : -r.amount), base);
    // Chuyển tiền nội bộ: tổng số dư không đổi; xem riêng một tài khoản thì tài khoản đi trừ, tài khoản đến cộng.
    if (method !== 'bank' || !bankAccountId) return moved;
    return transferRows()
      .filter((r) => r.postingDate <= until)
      .reduce((sum, r) => sum + (r.toBankAccountId === bankAccountId ? r.amount : 0) - (r.bankAccountId === bankAccountId ? r.amount : 0), moved);
  },

  /** Thu, chi (cả tiền mặt và tiền gửi) trong khoảng ngày; chuyển tiền nội bộ không tính. */
  async flows(from: string, to: string): Promise<{ date: string; kind: CashKind; amount: number }[]> {
    await delay(40);
    return allRows()
      .filter((r) => r.source !== 'bankTransfer' && r.postingDate >= from && r.postingDate <= to)
      .map((r) => ({ date: r.postingDate, kind: r.kind, amount: r.amount }));
  },

  /** Mọi phiếu thu, chi, chuyển tiền (tiền mặt và tiền gửi), cho báo cáo Quỹ và Ngân hàng. */
  rows: (): CashListRow[] => clone(allRows()),

  /** Mọi phiếu tiền mặt đến hết ngày `asOf`, cho hộp đối chiếu của Kiểm kê quỹ. */
  ledger(asOf: string): CashListRow[] {
    return allRows()
      .filter((r) => r.method === 'cash' && r.postingDate <= asOf)
      .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo));
  },

  /** Số phiếu theo id, để hiển thị phiếu xử lý chênh lệch kiểm kê. */
  numberOf: (id: string) => cashStore.vouchers.find((v) => v.id === id)?.voucherNo ?? '',

  async get(id: string): Promise<CashVoucher> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: CashVoucherInput): Promise<CashVoucher> {
    await delay();
    await assertValid(input);
    return save(`cv-${uid()}`, input);
  },

  async update(id: string, input: CashVoucherInput): Promise<CashVoucher> {
    await delay();
    find(id);
    await assertValid(input, id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    const count = cashCountStore.counts.find((c) => c.adjustVoucherId === id);
    if (count) throw new Error(`Phiếu này là phiếu xử lý chênh lệch của biên bản kiểm kê quỹ ${count.countNo}; xóa hoặc bỏ xử lý ở biên bản đó trước.`);
    cashStore.vouchers = others(id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh: phiếu thu PT + 5 chữ số, phiếu chi PC + 5; sửa tay được. */
  async nextNumber(kind: CashKind, method: CashMethod = 'cash', bankPayMethod: BankPayMethod | null = null): Promise<string> {
    await delay(60);
    // Tiền gửi có dãy riêng theo ảnh MISA: thu NTTK, ủy nhiệm chi UNC.
    if (method === 'bank') {
      const prefix = kind === 'receipt' ? 'NTTK' : BANK_PAY_PREFIX[bankPayMethod ?? 'transfer'];
      const start = kind === 'receipt' ? 12920 : { transfer: 11572, cheque: 1, chequeCash: 0 }[bankPayMethod ?? 'transfer'];
      return nextNumber(prefix, 5, start, cashStore.vouchers.map((v) => v.voucherNo));
    }
    return nextNumber(kind === 'receipt' ? 'PT' : 'PC', 5, kind === 'receipt' ? 3500 : 3900, [...usedNumbers(kind), ...cashNumbersOf(kind === 'receipt' ? 'PT' : 'PC')]);
  },

  /** Hóa đơn còn nợ của một đối tượng, để chọn ở hộp "Thu tiền khách hàng", "Trả tiền nhà cung cấp". */
  async settleDocs(kind: CashKind, partnerId: string | null, asOf: string, range?: { from: string; to: string }): Promise<SettleDoc[]> {
    await delay();
    const rows = await debtsDb.list(kind === 'receipt' ? 'receivable' : 'payable', asOf);
    return clone(
      rows
        .filter((r) => partnerId === null || r.partnerId === partnerId)
        .flatMap((r) => (r.docs ?? []).map((d) => ({ row: r, d })))
        .filter(({ d }) => d.outstanding > 0 && (d.docKind === 'salesVoucher' || d.docKind === 'purchaseVoucher' || d.docKind === 'opening'))
        .filter(({ d }) => !range || (d.voucherDate >= range.from && d.voucherDate <= range.to))
        .sort((a, b) => a.d.voucherDate.localeCompare(b.d.voucherDate) || a.d.voucherNo.localeCompare(b.d.voucherNo))
        .map(({ row, d }) => ({
          id: d.id,
          docKind: d.docKind as SettleDoc['docKind'],
          docId: d.docId,
          partnerId: row.partnerId,
          partnerCode: row.code,
          partnerName: row.name,
          voucherDate: d.voucherDate,
          voucherNo: d.voucherNo,
          invoiceNo: d.invoiceNo,
          invoiceDate: d.invoiceDate,
          description: d.description ?? '',
          dueDate: d.dueDate,
          amount: d.amount,
          outstanding: d.outstanding,
          paymentTerm: d.paymentTerm ?? '',
          employeeId: d.employeeId ?? null,
        })),
    );
  },

  /**
   * "Thu tiền khách hàng" (kind receipt) hoặc "Trả tiền nhà cung cấp" (payment): một phiếu, mỗi hóa đơn một dòng;
   * số tiền dư không gắn hóa đơn nào là thu (trả) trước của đối tượng.
   */
  async settle(args: {
    kind: CashKind;
    method: CashMethod;
    bankPayMethod?: BankPayMethod | null;
    partner: { id: string; code: string; name: string; address: string };
    date: string;
    total: number;
    employeeId: string | null;
    items: SettleItem[];
  }): Promise<CashVoucher> {
    await delay();
    const { kind, partner, items } = args;
    const receipt = kind === 'receipt';
    const debtAccount = receipt ? '131' : '331';
    const line = (description: string, amount: number) => ({
      ...createEmptyCashLine(),
      description,
      debitAccount: receipt ? cashAccountOf(args.method) : debtAccount,
      creditAccount: receipt ? debtAccount : cashAccountOf(args.method),
      amount,
      partnerId: partner.id,
      partnerCode: partner.code,
      partnerName: partner.name,
    });
    const paid = items.filter((i) => i.amount > 0);
    const lines = paid.map((i) => line(`${receipt ? 'Thu tiền khách hàng' : 'Trả tiền nhà cung cấp'} theo ${i.doc.voucherNo}`, i.amount));
    const allocated = paid.reduce((sum, i) => sum + i.amount, 0);
    if (args.total > allocated) lines.push(line(receipt ? 'Khách hàng trả trước' : 'Trả trước nhà cung cấp', args.total - allocated));
    const settlements: CashSettlement[] = paid.map((i) => ({ docKind: i.doc.docKind, docId: i.doc.docId, amount: i.amount, discount: i.discount }));
    const bankPayMethod = args.method === 'bank' && !receipt ? (args.bankPayMethod ?? 'transfer') : null;
    const voucherNo = await this.nextNumber(kind, args.method, bankPayMethod);
    const input: CashVoucherInput = {
      ...emptyCashVoucherExtras(),
      bankPayMethod,
      kind,
      method: args.method,
      bankAccountId: null,
      voucherNo,
      postingDate: args.date,
      voucherDate: args.date,
      partnerId: partner.id,
      partnerCode: partner.code,
      partnerName: partner.name,
      address: partner.address,
      person: '',
      reason: 'other',
      reasonText: receipt ? 'Thu tiền khách hàng' : 'Trả tiền nhà cung cấp',
      employeeId: args.employeeId,
      attached: '',
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      lines,
      settlements,
    };
    await assertValid(input);
    return save(`cv-${uid()}`, input);
  },

  /**
   * Khoản thuế, bảo hiểm phải nộp cho hộp Nộp thuế, Nộp bảo hiểm. MISA lấy từ sổ cái (dư có TK 3331, 338x);
   * phần mềm chưa có sổ cái, bảng lương, thuế GTGT ở chứng từ bán nên để trống cho tới khi có dữ liệu `[XÁC NHẬN]` 07/12/2026.
   */
  async liabilities(_kind: LiabilityKind): Promise<CashLiability[]> {
    await delay();
    return [];
  },

  /** Chứng từ mua hàng nhập khẩu còn thuế phải nộp; để trống cho tới khi chứng từ mua có các trường thuế nhập khẩu. */
  async importTaxDocs(): Promise<ImportTaxDoc[]> {
    await delay();
    return [];
  },

  /** Nộp thuế, nộp bảo hiểm: một phiếu chi, mỗi khoản một dòng (Nợ TK phải nộp, Có TK tiền). */
  async payLiabilities(args: {
    kind: LiabilityKind;
    method: CashMethod;
    bankPayMethod?: BankPayMethod | null;
    date: string;
    items: { liability: CashLiability; amount: number }[];
  }): Promise<CashVoucher> {
    await delay();
    const paid = args.items.filter((i) => i.amount > 0);
    if (paid.length === 0) throw new Error('Chưa chọn khoản nào để nộp.');
    const tax = args.kind === 'tax';
    const bankPayMethod = args.method === 'bank' ? (args.bankPayMethod ?? 'transfer') : null;
    const voucherNo = await this.nextNumber('payment', args.method, bankPayMethod);
    const input: CashVoucherInput = {
      ...emptyCashVoucherExtras(),
      bankPayMethod,
      kind: 'payment',
      method: args.method,
      bankAccountId: null,
      voucherNo,
      postingDate: args.date,
      voucherDate: args.date,
      partnerId: null,
      partnerCode: '',
      partnerName: '',
      address: '',
      person: '',
      reason: tax ? 'taxPayment' : 'insurancePayment',
      reasonText: tax ? 'Nộp thuế' : 'Nộp bảo hiểm',
      employeeId: null,
      attached: '',
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      lines: paid.map((i) => ({
        ...createEmptyCashLine(),
        description: `Nộp ${i.liability.name}`,
        debitAccount: i.liability.account,
        creditAccount: cashAccountOf(args.method),
        amount: i.amount,
      })),
      settlements: [],
    };
    await assertValid(input);
    return save(`cv-${uid()}`, input);
  },

  /**
   * "Thu tiền khách hàng hàng loạt": hóa đơn của nhiều khách hàng một lần, mỗi khách hàng một phiếu thu.
   * [GIẢ ĐỊNH] Một phiếu cho mỗi khách hàng (chưa có ảnh kết quả của MISA).
   */
  async settleBatch(args: { method: CashMethod; date: string; employeeId: string | null; items: SettleItem[] }): Promise<CashVoucher[]> {
    const groups = new Map<string, SettleItem[]>();
    for (const item of args.items.filter((i) => i.amount > 0)) groups.set(item.doc.partnerId, [...(groups.get(item.doc.partnerId) ?? []), item]);
    if (groups.size === 0) throw new Error('Chưa có hóa đơn nào được thu.');
    const created: CashVoucher[] = [];
    for (const items of groups.values()) {
      const first = items[0]!.doc;
      created.push(
        await this.settle({
          kind: 'receipt',
          method: args.method,
          partner: { id: first.partnerId, code: first.partnerCode, name: first.partnerName, address: '' },
          date: args.date,
          total: items.reduce((sum, i) => sum + i.amount, 0),
          employeeId: args.employeeId,
          items,
        }),
      );
    }
    return created;
  },
};
