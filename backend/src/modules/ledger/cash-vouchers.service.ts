import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { BANK_PAY_PREFIX, cashAccountOf, cashDocLabel, cashTotalOf, createEmptyCashLine, emptyCashVoucherExtras, type BankPayMethod, type BankTransfer, type CashKind, type CashLiability, type CashLine, type CashListRow, type CashMethod, type CashSettlement, type CashVoucher, type ImportTaxDoc, type LiabilityKind, type SettleDoc } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import { todayIso } from '@/common/today';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { defaultFund } from '../inventory/funds';
import { replaceGl, type GlEntry } from '../inventory/gl';
import { DebtsService } from './debts.service';
import { groupBy } from '@/common/group';

type Trx = Transaction<DB>;
type Conn = Db | Trx;
type Raw = Record<string, string | null>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const str = (max = 255) => z.string().trim().max(max).default('');
const idOpt = z.string().nullable().default(null);

const lineSchema = z.object({
  id: z.string().default(''),
  description: str(500),
  debitAccount: z.string().trim().min(1, 'Mọi dòng phải có TK Nợ và TK Có.').max(20),
  creditAccount: z.string().trim().min(1, 'Mọi dòng phải có TK Nợ và TK Có.').max(20),
  amount: z.number().gt(0, 'Số tiền của các dòng phải lớn hơn 0.').max(1e15),
  partnerId: idOpt,
  bankAccount: str(100),
  vatAccount: str(20),
  vatAmount: z.number().min(0).default(0),
  vatRate: z.number().min(0).max(100).default(0),
  preTaxAmount: z.number().min(0).default(0),
  invoiceDate: z.string().default(''),
  invoiceNo: str(50),
  purchaseGoodsGroup: str(5),
  vendorId: idOpt,
  vendorName: str(255),
  vendorTaxCode: str(20),
  department: str(50),
  project: str(50),
  salesOrder: str(50),
  salesContract: str(50),
  incomeExpenseItem: str(50),
  loanNo: str(50),
  statCode: str(50),
});

export const cashVoucherSchema = z.object({
  kind: z.enum(['receipt', 'payment']),
  method: z.enum(['cash', 'bank']),
  bankAccountId: idOpt,
  bankPayMethod: z.enum(['transfer', 'cheque', 'chequeCash']).nullable().default(null),
  receiverAccountNo: str(100),
  receiverBankName: str(255),
  idNo: str(50),
  idIssueDate: z.string().default(''),
  idIssuePlace: str(255),
  voucherNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  postingDate: isoDate,
  voucherDate: isoDate,
  partnerId: idOpt,
  partnerName: str(255),
  address: str(500),
  person: str(255),
  reason: str(30),
  reasonText: str(500),
  employeeId: idOpt,
  attached: str(50),
  referenceNote: str(500),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  exchangeRate: z.number().gt(0).default(1),
  lines: z.array(lineSchema).min(1, 'Phiếu cần có ít nhất một dòng hạch toán.'),
  settlements: z.array(z.object({ docKind: z.enum(['salesVoucher', 'purchaseVoucher', 'opening']), docId: z.string().min(1), amount: z.number().min(0), discount: z.number().min(0).default(0) })).default([]),
});
export type CashVoucherInput = z.infer<typeof cashVoucherSchema>;

export const transferSchema = z.object({
  transferNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  postingDate: isoDate,
  voucherDate: isoDate,
  fromAccountId: z.string().regex(/^\d+$/, 'Chọn tài khoản chuyển đi.'),
  toAccountId: z.string().regex(/^\d+$/, 'Chọn tài khoản chuyển đến.'),
  reason: str(500),
  referenceNote: str(500),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  exchangeRate: z.number().gt(0).default(1),
  lines: z.array(z.object({ id: z.string().default(''), description: str(500), debitAccount: z.string().min(1), creditAccount: z.string().min(1), amount: z.number().gt(0, 'Số tiền của các dòng phải lớn hơn 0.'), project: str(50) })).min(1, 'Phiếu cần có ít nhất một dòng.'),
});
export type TransferInput = z.infer<typeof transferSchema>;

const settleItem = z.object({ docKind: z.enum(['salesVoucher', 'purchaseVoucher', 'opening']), docId: z.string().min(1), voucherNo: z.string().default(''), amount: z.number().min(0), discount: z.number().min(0).default(0) });
export const settleSchema = z.object({ kind: z.enum(['receipt', 'payment']), method: z.enum(['cash', 'bank']), bankPayMethod: z.enum(['transfer', 'cheque', 'chequeCash']).nullable().default(null), partnerId: z.string().regex(/^\d+$/), date: isoDate, total: z.number().min(0), employeeId: idOpt, items: z.array(settleItem) });
export const settleBatchSchema = z.object({ method: z.enum(['cash', 'bank']), date: isoDate, employeeId: idOpt, items: z.array(settleItem.extend({ partnerId: z.string().regex(/^\d+$/) })) });
export const payLiabilitiesSchema = z.object({ kind: z.enum(['tax', 'insurance']), method: z.enum(['cash', 'bank']), bankPayMethod: z.enum(['transfer', 'cheque', 'chequeCash']).nullable().default(null), date: isoDate, items: z.array(z.object({ name: z.string(), account: z.string(), amount: z.number().min(0) })) });
export type SettleInput = z.infer<typeof settleSchema>;
export type SettleBatchInput = z.infer<typeof settleBatchSchema>;
export type PayLiabilitiesInput = z.infer<typeof payLiabilitiesSchema>;

const REASON_TO_CODE: Record<CashKind, Record<string, string>> = {
  receipt: { bankWithdrawal: 'BANK_WITHDRAWAL', vatRefund: 'VAT_REFUND', advanceRefund: 'ADVANCE_RETURN', other: 'OTHER_RECEIPT' },
  payment: { other: 'OTHER_PAYMENT', staffAdvance: 'EMPLOYEE_ADVANCE', taxPayment: 'TAX_PAYMENT', insurancePayment: 'INSURANCE_PAYMENT' },
};
const CODE_TO_REASON: Record<string, string> = { BANK_WITHDRAWAL: 'bankWithdrawal', VAT_REFUND: 'vatRefund', ADVANCE_RETURN: 'advanceRefund', EMPLOYEE_ADVANCE: 'staffAdvance', TAX_PAYMENT: 'taxPayment', INSURANCE_PAYMENT: 'insurancePayment' };
const docTypeOf = (kind: CashKind, method: CashMethod) => (method === 'cash' ? (kind === 'receipt' ? 'CASH_RECEIPT' : 'CASH_PAYMENT') : kind === 'receipt' ? 'BANK_RECEIPT' : 'BANK_PAYMENT');
const num = (s: string | null | undefined) => Number(s ?? 0);

/** Phiếu thu, chi tiền mặt và tiền gửi, chuyển tiền nội bộ; sổ quỹ gồm cả phiếu sinh kèm từ chứng từ bán, mua, hàng trả lại. */
@Injectable()
export class CashVouchersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly debts: DebtsService,
  ) {}

  /* ---------- Đọc ---------- */

  private async load(db: Conn, ids: string[]): Promise<CashVoucher[]> {
    if (!ids.length) return [];
    const heads = await db.selectFrom('cashVoucher as v').leftJoin('accountObject as c', 'c.accountObjectId', 'v.accountObjectId').selectAll('v').select('c.objectCode as partnerCode').where('v.cashVoucherId', 'in', ids).where('v.docType', '<>', 'INTERNAL_TRANSFER').execute();
    if (!heads.length) return [];
    const lines = await db.selectFrom('cashVoucherLine as l').leftJoin('accountObject as c', 'c.accountObjectId', 'l.accountObjectId').leftJoin('accountObject as vd', 'vd.accountObjectId', 'l.vendorId').selectAll('l').select(['c.objectCode as partnerCode', 'vd.objectCode as vendorCode']).where('l.cashVoucherId', 'in', ids).orderBy('l.sortOrder').execute();
    const linesOf = groupBy(lines, (l) => l.cashVoucherId);
    return heads.map((v) => {
      const e = (v.extra ?? {}) as Record<string, any>;
      const kind: CashKind = v.docType.endsWith('RECEIPT') ? 'receipt' : 'payment';
      const own = linesOf.get(v.cashVoucherId) ?? [];
      const settlements: CashSettlement[] = [];
      const outLines = own.map((l): CashLine => {
        const x = (l.extra ?? {}) as Record<string, any>;
        if (l.settleSalesVoucherId) settlements.push({ docKind: 'salesVoucher', docId: l.settleSalesVoucherId, amount: l.amountOc, discount: l.discountAmountOc });
        else if (l.settlePurchaseVoucherId) settlements.push({ docKind: 'purchaseVoucher', docId: l.settlePurchaseVoucherId, amount: l.amountOc, discount: l.discountAmountOc });
        else if (x.openingDocId) settlements.push({ docKind: 'opening', docId: x.openingDocId, amount: l.amountOc, discount: l.discountAmountOc });
        return {
          ...createEmptyCashLine(), id: l.lineId, description: l.description ?? '', debitAccount: l.debitAccount, creditAccount: l.creditAccount, amount: l.amountOc, partnerId: l.accountObjectId, partnerCode: l.partnerCode ?? '', partnerName: l.objectName ?? '',
          bankAccount: x.bankAccount ?? '', vatAccount: l.vatAccount ?? '', vatAmount: l.vatAmount, vatRate: l.vatRate ?? 0, preTaxAmount: l.preTaxAmount ?? 0, invoiceDate: l.invoiceDate ?? '', invoiceNo: l.invoiceNo ?? '',
          purchaseGoodsGroup: l.purchaseGoodsGroup ? String(l.purchaseGoodsGroup) : '', vendorId: l.vendorId, vendorCode: l.vendorCode ?? '', vendorName: l.vendorName ?? '', vendorTaxCode: l.vendorTaxCode ?? '',
          department: l.department ?? '', project: l.project ?? '', salesOrder: x.salesOrder ?? '', salesContract: l.salesContractNo ?? '', incomeExpenseItem: l.cashFlowItem ?? '', loanNo: l.loanAgreementNo ?? '', statCode: l.statCode ?? '',
        };
      });
      return {
        ...emptyCashVoucherExtras(), id: v.cashVoucherId, kind, method: v.docType.startsWith('BANK') ? 'bank' : 'cash', bankAccountId: v.docType.startsWith('BANK') ? v.fundId : null, bankPayMethod: (e.bankPayMethod ?? null) as BankPayMethod | null,
        receiverAccountNo: e.receiverAccountNo ?? '', receiverBankName: e.receiverBankName ?? '', idNo: e.idNo ?? '', idIssueDate: e.idIssueDate ?? '', idIssuePlace: e.idIssuePlace ?? '', voucherNo: v.docNo, postingDate: v.postingDate, voucherDate: v.docDate,
        partnerId: v.accountObjectId, partnerCode: v.partnerCode ?? '', partnerName: v.objectName ?? '', address: v.address ?? '', person: v.personName ?? '', reason: CODE_TO_REASON[v.reasonCode] ?? 'other', reasonText: v.description ?? '', employeeId: v.employeeId,
        attached: e.attached ?? '', referenceNote: v.referenceNote ?? '', currencyCode: v.currencyCode, exchangeRate: v.exchangeRate, lines: outLines, settlements,
      } as CashVoucher;
    });
  }

  async get(id: string): Promise<CashVoucher> {
    const [v] = /^\d+$/.test(id) ? await this.load(this.db, [id]) : [];
    if (!v) throw notFound('Không tìm thấy phiếu.');
    return v;
  }

  /* ---------- Danh sách / sổ quỹ ---------- */

  private async rows(from: string | null, to: string | null): Promise<(CashListRow & { fundNo: string })[]> {
    const range = (col: ReturnType<typeof sql>) => sql`${from ? sql`AND ${col} >= ${from}` : sql``} ${to ? sql`AND ${col} <= ${to}` : sql``}`;
    const rows: (CashListRow & { fundNo: string })[] = [];
    const push = (r: Raw, p: { source: CashListRow['source']; kind: CashKind; method: CashMethod; counter?: string }) => {
      const amount = num(r.amount);
      const desc = r.description || '';
      const cashAcc = cashAccountOf(p.method);
      const counter = p.counter ?? '131';
      rows.push({
        id: r.id!, source: p.source, kind: p.kind, method: p.method, docLabel: cashDocLabel(p.kind, p.method, (r.pay_method as BankPayMethod | null) ?? null), bankAccountId: p.method === 'bank' ? (r.fund_id ?? null) : null, bankAccountNo: p.method === 'bank' ? (r.fund_no ?? '') : '', fundNo: r.fund_no ?? '',
        postingDate: r.posting_date!, voucherDate: r.doc_date!, voucherNo: r.doc_no ?? '', partnerName: r.partner ?? '', description: desc, amount, reasonLabel: r.reason ?? '',
        lines: [{ id: `${r.id}-line`, description: desc, debitAccount: p.kind === 'receipt' ? cashAcc : counter, creditAccount: p.kind === 'receipt' ? counter : cashAcc, amount, partnerCode: '', partnerName: r.partner ?? '' }],
      });
    };
    const q = async (query: ReturnType<typeof sql>) => (await (query as ReturnType<typeof sql<Raw>>).execute(this.db.withoutPlugins())).rows;
    for (const r of await q(sql`
      SELECT v.cash_voucher_id::text AS id, v.doc_type, v.doc_no, v.posting_date::text AS posting_date, v.doc_date::text AS doc_date, COALESCE(v.object_name, '') AS partner, COALESCE(v.description, '') AS reason, v.fund_id::text AS fund_id, f.bank_account_number AS fund_no, v.extra->>'bankPayMethod' AS pay_method,
             (SELECT description FROM cash_voucher_line l WHERE l.cash_voucher_id = v.cash_voucher_id ORDER BY sort_order LIMIT 1) AS description, v.total_amount::text AS amount, v.fund_id::text AS fund_ref, v.cash_voucher_id::text AS cvid
      FROM cash_voucher v JOIN fund_account f ON f.fund_id = v.fund_id WHERE v.is_posted ${range(sql`v.posting_date`)}`)) {
      const lines = await this.db.selectFrom('cashVoucherLine').select(['lineId', 'description', 'debitAccount', 'creditAccount', 'amountOc', 'objectName']).where('cashVoucherId', '=', r.id!).orderBy('sortOrder').execute();
      const type = r.doc_type!;
      const kind: CashKind = type.endsWith('RECEIPT') ? 'receipt' : 'payment';
      const transfer = type === 'INTERNAL_TRANSFER';
      const method: CashMethod = type.startsWith('BANK') || transfer ? 'bank' : 'cash';
      const to = transfer ? (await this.db.selectFrom('cashVoucherLine as l').leftJoin('fundAccount as f', 'f.fundId', 'l.bankFundId').select(['l.bankFundId', 'f.bankAccountNumber']).where('l.cashVoucherId', '=', r.id!).executeTakeFirst()) : undefined;
      rows.push({
        id: r.id!, source: transfer ? 'bankTransfer' : 'cash', kind: transfer ? 'payment' : kind, method, docLabel: transfer ? 'Chuyển tiền nội bộ' : cashDocLabel(kind, method, (r.pay_method as BankPayMethod | null) ?? null), bankAccountId: method === 'bank' ? (r.fund_id ?? null) : null, toBankAccountId: transfer ? (to?.bankFundId ?? null) : undefined,
        bankAccountNo: method === 'bank' ? (r.fund_no ?? '') : '', fundNo: r.fund_no ?? '', postingDate: r.posting_date!, voucherDate: r.doc_date!, voucherNo: r.doc_no!, partnerName: r.partner ?? '', description: r.description || r.reason || '', amount: num(r.amount), reasonLabel: r.reason ?? '',
        lines: lines.map((l) => ({ id: l.lineId, description: l.description ?? '', debitAccount: l.debitAccount, creditAccount: l.creditAccount, amount: l.amountOc, partnerCode: '', partnerName: l.objectName ?? '' })),
      });
    }
    for (const r of await q(sql`SELECT v.sales_voucher_id::text AS id, v.cash_no AS doc_no, COALESCE(v.posting_date, (v.extra->>'postingDate')::date)::text AS posting_date, COALESCE(v.doc_date, (v.extra->>'voucherDate')::date)::text AS doc_date, v.customer_name AS partner, 'Thu tiền bán hàng' AS reason,
        'Thu tiền bán hàng ' || COALESCE(NULLIF(v.voucher_no, ''), v.cash_no) AS description, v.total_payment::text AS amount, v.fund_id::text AS fund_id, f.bank_account_number AS fund_no, v.payment_method AS pm
        FROM sales_voucher v LEFT JOIN fund_account f ON f.fund_id = v.fund_id WHERE v.payment_status = 'PAID' ${range(sql`COALESCE(v.posting_date, (v.extra->>'postingDate')::date)`)}`)) push(r, { source: 'salesVoucher', kind: 'receipt', method: r.pm === 'BANK' ? 'bank' : 'cash' });
    for (const r of await q(sql`SELECT v.purchase_voucher_id::text AS id, v.doc_no, v.posting_date::text AS posting_date, v.doc_date::text AS doc_date, v.vendor_name AS partner, 'Chi tiền mua hàng' AS reason,
        COALESCE(NULLIF(v.extra->>'payReason', ''), 'Chi tiền mua hàng ' || COALESCE(v.voucher_no, '')) AS description, v.total_payment::text AS amount, v.fund_id::text AS fund_id, f.bank_account_number AS fund_no, v.payment_method AS pm
        FROM purchase_voucher v LEFT JOIN fund_account f ON f.fund_id = v.fund_id WHERE v.payment_status = 'PAID' AND v.posting_date IS NOT NULL ${range(sql`v.posting_date`)}`)) push(r, { source: 'purchaseVoucher', kind: 'payment', method: r.pm === 'CASH' ? 'cash' : 'bank', counter: '331' });
    for (const r of await q(sql`SELECT r.sales_return_id::text AS id, r.doc_no, COALESCE(r.posting_date, (r.extra->>'postingDate')::date)::text AS posting_date, COALESCE(r.doc_date, (r.extra->>'voucherDate')::date)::text AS doc_date, r.customer_name AS partner, 'Trả lại tiền khách hàng' AS reason,
        COALESCE(r.description, 'Trả lại tiền hàng bán ' || COALESCE(r.doc_no, '')) AS description, r.total_payment::text AS amount, r.fund_id::text AS fund_id, f.bank_account_number AS fund_no
        FROM sales_return r LEFT JOIN fund_account f ON f.fund_id = r.fund_id WHERE r.settlement_method = 'CASH_REFUND' ${range(sql`COALESCE(r.posting_date, (r.extra->>'postingDate')::date)`)}`)) push(r, { source: 'salesReturn', kind: 'payment', method: 'cash' });
    for (const r of await q(sql`SELECT r.purchase_return_id::text AS id, r.doc_no, COALESCE(r.posting_date, (r.extra->>'postingDate')::date)::text AS posting_date, COALESCE(r.doc_date, (r.extra->>'voucherDate')::date)::text AS doc_date, r.vendor_name AS partner, 'Nhận lại tiền nhà cung cấp' AS reason,
        COALESCE(NULLIF(r.extra->'header'->>'cashReason', ''), 'Nhận lại tiền hàng mua ' || COALESCE(r.doc_no, '')) AS description, r.total_payment::text AS amount, r.fund_id::text AS fund_id, f.bank_account_number AS fund_no
        FROM purchase_return r LEFT JOIN fund_account f ON f.fund_id = r.fund_id WHERE r.settlement_method = 'CASH_RECEIPT' ${range(sql`COALESCE(r.posting_date, (r.extra->>'postingDate')::date)`)}`)) push(r, { source: 'purchaseReturn', kind: 'receipt', method: 'cash', counter: '331' });
    return rows;
  }

  async list(params: { from: string; to: string; method: CashMethod; bankAccountId?: string | null }): Promise<CashListRow[]> {
    return (await this.rows(params.from, params.to))
      .filter((r) => r.method === params.method)
      .filter((r) => !params.bankAccountId || r.bankAccountId === params.bankAccountId || r.toBankAccountId === params.bankAccountId)
      .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo))
      .map(({ fundNo: _f, ...r }) => r);
  }

  /** Mọi phiếu thu, chi, chuyển tiền (tiền mặt và tiền gửi) đến hết ngày, cho báo cáo Quỹ, Ngân hàng, kiểm kê quỹ. */
  async ledger(to: string, method?: CashMethod): Promise<CashListRow[]> {
    return (await this.rows(null, to)).filter((r) => !method || r.method === method).sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo)).map(({ fundNo: _f, ...r }) => r);
  }

  /** Tồn quỹ đến hết ngày `asOf` (mặc định hôm nay), gồm số dư đầu kỳ. */
  async balance(method: CashMethod, asOf?: string, bankAccountId?: string | null): Promise<number> {
    const until = asOf ?? todayIso();
    const fundType = method === 'cash' ? 'CASH' : 'BANK';
    const opening = method === 'cash'
      ? await sql<{ n: string }>`SELECT COALESCE(SUM(debit - credit), 0)::text AS n FROM opening_balance WHERE kind = 'ACCOUNT' AND account_no LIKE '111%'`.execute(this.db.withoutPlugins())
      : await sql<{ n: string }>`SELECT COALESCE(SUM(debit - credit), 0)::text AS n FROM opening_balance WHERE kind = 'BANK' ${bankAccountId ? sql`AND fund_id = ${bankAccountId}` : sql``}`.execute(this.db.withoutPlugins());
    const moved = await sql<{ n: string }>`
      SELECT (COALESCE(SUM(CASE WHEN df.fund_type = ${fundType} ${bankAccountId ? sql`AND df.fund_id = ${bankAccountId}` : sql``} THEN g.amount ELSE 0 END), 0)
            - COALESCE(SUM(CASE WHEN cf.fund_type = ${fundType} ${bankAccountId ? sql`AND cf.fund_id = ${bankAccountId}` : sql``} THEN g.amount ELSE 0 END), 0))::text AS n
      FROM general_ledger g LEFT JOIN fund_account df ON df.fund_id = g.debit_fund_id LEFT JOIN fund_account cf ON cf.fund_id = g.credit_fund_id WHERE g.posting_date <= ${until}`.execute(this.db.withoutPlugins());
    return Number(opening.rows[0]?.n ?? 0) + Number(moved.rows[0]?.n ?? 0);
  }

  /** Thu, chi (cả tiền mặt và tiền gửi) trong khoảng ngày; chuyển tiền nội bộ không tính. */
  async flows(from: string, to: string) {
    return (await this.rows(from, to)).filter((r) => r.source !== 'bankTransfer').map((r) => ({ date: r.postingDate, kind: r.kind, amount: r.amount }));
  }

  /* ---------- Số chứng từ ---------- */

  async nextNumber(kind: CashKind, method: CashMethod = 'cash', bankPayMethod: BankPayMethod | null = null): Promise<string> {
    if (method === 'bank') {
      const prefix = kind === 'receipt' ? 'NTTK' : BANK_PAY_PREFIX[bankPayMethod ?? 'transfer'];
      const start = kind === 'receipt' ? 12920 : { transfer: 11572, cheque: 1, chequeCash: 0 }[bankPayMethod ?? 'transfer'];
      return nextNumber(this.db, prefix, 5, start, [{ table: 'cash_voucher', column: 'doc_no' }]);
    }
    return kind === 'receipt'
      ? nextNumber(this.db, 'PT', 5, 3500, [{ table: 'cash_voucher', column: 'doc_no' }, { table: 'sales_voucher', column: 'cash_no' }, { table: 'purchase_return', column: 'doc_no' }])
      : nextNumber(this.db, 'PC', 5, 3900, [{ table: 'cash_voucher', column: 'doc_no' }, { table: 'purchase_voucher', column: 'doc_no' }, { table: 'sales_return', column: 'doc_no' }]);
  }

  /* ---------- Ghi ---------- */

  private async fundOf(trx: Trx, input: Pick<CashVoucherInput, 'method' | 'kind' | 'bankAccountId'>) {
    if (input.method === 'cash') return defaultFund(trx, 'CASH', input.kind === 'receipt' ? 'in' : 'out');
    if (input.bankAccountId) {
      const f = await trx.selectFrom('fundAccount').select(['fundId', 'accountNo']).where('fundId', '=', input.bankAccountId).where('fundType', '=', 'BANK').executeTakeFirst();
      if (!f) throw badRequest('Tài khoản ngân hàng không còn tồn tại.');
      return f;
    }
    return defaultFund(trx, 'BANK', input.kind === 'receipt' ? 'in' : 'out');
  }

  private async assertNumber(trx: Trx, input: CashVoucherInput, docType: string, exceptId: string | null) {
    const no = input.voucherNo.trim().toLocaleLowerCase('vi');
    const dup = await sql`SELECT 1 FROM (
        SELECT cash_voucher_id::text AS id, doc_no FROM cash_voucher WHERE doc_type = ${docType}
        ${input.method === 'cash' ? (input.kind === 'receipt' ? sql`UNION ALL SELECT NULL, cash_no FROM sales_voucher UNION ALL SELECT NULL, doc_no FROM purchase_return` : sql`UNION ALL SELECT NULL, doc_no FROM purchase_voucher UNION ALL SELECT NULL, doc_no FROM sales_return`) : sql``}
      ) t WHERE lower(doc_no) = ${no} ${exceptId ? sql`AND (id IS NULL OR id <> ${exceptId})` : sql``} LIMIT 1`.execute(trx);
    if (dup.rows.length) throw conflict(`Số chứng từ "${input.voucherNo}" đã tồn tại.`);
  }

  private async write(trx: Trx, input: CashVoucherInput, actor: Actor, id: string | null): Promise<string> {
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.reasonText.trim()) throw badRequest(input.kind === 'receipt' ? 'Nhập lý do thu.' : 'Nhập lý do chi.');
    const docType = docTypeOf(input.kind, input.method);
    await this.assertNumber(trx, input, docType, id);
    const fund = await this.fundOf(trx, input);
    const objectIds = [...new Set([input.partnerId, input.employeeId, ...input.lines.flatMap((l) => [l.partnerId, l.vendorId])].filter((v): v is string => !!v))];
    const objects = objectIds.length ? await trx.selectFrom('accountObject').select(['accountObjectId', 'objectName']).where('accountObjectId', 'in', objectIds).execute() : [];
    if (objects.length !== objectIds.length) throw badRequest('Đối tượng không còn tồn tại trong danh mục.');
    const nameOf = new Map(objects.map((o) => [o.accountObjectId, o.objectName]));
    const accounts = [...new Set(input.lines.flatMap((l) => [l.debitAccount, l.creditAccount, l.vatAccount].filter(Boolean)))];
    const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts).execute()).map((a) => a.accountNo));
    const unknown = accounts.filter((a) => !found.has(a));
    if (unknown.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${unknown.join(', ')}.`);

    // Phần trừ vào hóa đơn không vượt số còn nợ (không tính chính phiếu này).
    if (input.settlements.length) {
      const prev = id ? await this.load(trx, [id]) : [];
      // Khóa kèm loại: ID số dư đầu kỳ trùng được với ID chứng từ bán, mua.
      const keyOf = (d: { docKind: string; docId: string }) => `${d.docKind}:${d.docId}`;
      const before = new Map<string, number>();
      for (const s of prev[0]?.settlements ?? []) before.set(keyOf(s), (before.get(keyOf(s)) ?? 0) + s.amount + s.discount);
      const debts = await this.debts.list(input.kind === 'receipt' ? 'receivable' : 'payable', input.postingDate);
      const docs = new Map(debts.flatMap((d) => d.docs).map((d) => [keyOf(d), d]));
      const used = new Map<string, number>();
      for (const s of input.settlements) {
        const total = (used.get(keyOf(s)) ?? 0) + s.amount + s.discount;
        used.set(keyOf(s), total);
        const doc = docs.get(keyOf(s));
        const left = (doc?.outstanding ?? 0) + (before.get(keyOf(s)) ?? 0);
        if (total > left + 1e-9) throw badRequest(`Hóa đơn ${doc?.voucherNo ?? ''} chỉ còn nợ ${left}.`);
      }
    }

    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const total = cashTotalOf(input.lines as unknown as Pick<CashLine, 'amount'>[]);
    const settleCode = input.settlements.length > 0 ? (input.kind === 'receipt' ? 'CUSTOMER_PAYMENT' : 'VENDOR_PAYMENT') : (REASON_TO_CODE[input.kind][input.reason] ?? (input.kind === 'receipt' ? 'OTHER_RECEIPT' : 'OTHER_PAYMENT'));
    const values = {
      docType, docNo: input.voucherNo.trim(), postingDate: input.postingDate, docDate: input.voucherDate, fundId: fund.fundId, accountObjectId: input.partnerId, objectName: input.partnerId ? (nameOf.get(input.partnerId) ?? input.partnerName) : (input.partnerName || null),
      personName: input.person || null, address: input.address || null, reasonCode: settleCode, description: input.reasonText || null, employeeId: input.employeeId, attachmentCount: /^\d+$/.test(input.attached) ? Number(input.attached) : null, referenceNote: input.referenceNote || null,
      currencyCode: input.currencyCode, exchangeRate: rate, totalAmountOc: total, totalAmount: vnd(total),
      extra: JSON.stringify({ bankPayMethod: input.bankPayMethod, receiverAccountNo: input.receiverAccountNo, receiverBankName: input.receiverBankName, idNo: input.idNo, idIssueDate: input.idIssueDate, idIssuePlace: input.idIssuePlace, attached: input.attached }),
    };
    if (id) {
      await trx.updateTable('cashVoucher').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('cashVoucherId', '=', id).execute();
      await trx.deleteFrom('cashVoucherLine').where('cashVoucherId', '=', id).execute();
    } else {
      id = (await trx.insertInto('cashVoucher').values({ ...values, isPosted: true, postedAt: new Date(), createdBy: actor.user.id }).returning('cashVoucherId').executeTakeFirstOrThrow()).cashVoucherId;
    }
    let order = 0;
    for (const [i, l] of input.lines.entries()) {
      const s = input.settlements[i];
      await trx.insertInto('cashVoucherLine').values({
        cashVoucherId: id, sortOrder: ++order, description: l.description || null, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: l.amount, amount: vnd(l.amount),
        accountObjectId: l.partnerId, objectName: l.partnerId ? (nameOf.get(l.partnerId) ?? null) : null, department: l.department || null, project: l.project || null, salesContractNo: l.salesContract || null, cashFlowItem: l.incomeExpenseItem || null,
        loanAgreementNo: l.loanNo || null, statCode: l.statCode || null, settleSalesVoucherId: s?.docKind === 'salesVoucher' && /^\d+$/.test(s.docId) ? s.docId : null, settlePurchaseVoucherId: s?.docKind === 'purchaseVoucher' && /^\d+$/.test(s.docId) ? s.docId : null,
        discountAmountOc: s?.discount ?? 0, discountAmount: vnd(s?.discount ?? 0), vatAccount: l.vatAccount || null, vatAmount: l.vatAmount, vatRate: l.vatRate || null, preTaxAmount: l.preTaxAmount || null, invoiceDate: l.invoiceDate || null, invoiceNo: l.invoiceNo || null,
        purchaseGoodsGroup: /^[1-5]$/.test(l.purchaseGoodsGroup) ? Number(l.purchaseGoodsGroup) : null, vendorId: l.vendorId, vendorName: l.vendorId ? (nameOf.get(l.vendorId) ?? l.vendorName) : (l.vendorName || null), vendorTaxCode: l.vendorTaxCode || null,
        extra: JSON.stringify({ bankAccount: l.bankAccount, salesOrder: l.salesOrder, ...(s?.docKind === 'opening' ? { openingDocId: s.docId } : {}) }),
      }).execute();
    }
    await this.postGl(trx, id!);
    return id!;
  }

  private async postGl(trx: Trx, id: string) {
    const [v] = await this.load(trx, [id]);
    if (!v) return;
    const fundRow = await trx.selectFrom('cashVoucher as c').innerJoin('fundAccount as f', 'f.fundId', 'c.fundId').select(['f.fundId', 'f.accountNo']).where('c.cashVoucherId', '=', id).executeTakeFirstOrThrow();
    const vnd = (oc: number) => Math.round(oc * v.exchangeRate);
    const entries: GlEntry[] = [];
    const receipt = v.kind === 'receipt';
    for (const [i, l] of v.lines.entries()) {
      const s = v.settlements[i];
      const base = { refLineId: l.id, accountObjectId: l.partnerId ?? v.partnerId, employeeId: v.employeeId, description: l.description || v.reasonText, department: l.department, project: l.project, expenseItem: l.incomeExpenseItem };
      const fundSide = (debit: string, credit: string): Pick<GlEntry, 'debitFundId' | 'creditFundId'> => ({ debitFundId: debit === fundRow.accountNo ? fundRow.fundId : null, creditFundId: credit === fundRow.accountNo ? fundRow.fundId : null });
      const main = l.vatAmount > 0 && l.vatAccount ? l.amount - l.vatAmount : l.amount;
      if (main > 0) entries.push({ ...base, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: main, amount: vnd(main), ...fundSide(l.debitAccount, l.creditAccount) });
      if (l.vatAmount > 0 && l.vatAccount) entries.push({ ...base, debitAccount: l.vatAccount, creditAccount: l.creditAccount, amountOc: l.vatAmount, amount: vnd(l.vatAmount), ...fundSide(l.vatAccount, l.creditAccount) });
      // Chiết khấu thanh toán [GIẢ ĐỊNH]: thu — Nợ 635 / Có 131; trả — Nợ 331 / Có 515.
      if (s && s.discount > 0) entries.push({ ...base, debitAccount: receipt ? '635' : '331', creditAccount: receipt ? '131' : '515', amountOc: s.discount, amount: vnd(s.discount) });
    }
    await replaceGl(trx, { refType: 'CASH_VOUCHER', refId: id, postingDate: v.postingDate, docDate: v.voucherDate, docNo: v.voucherNo, currencyCode: v.currencyCode }, entries);
  }

  async create(input: CashVoucherInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: cashDocLabel(input.kind, input.method, input.bankPayMethod), action: 'add', reference: `Số chứng từ: ${input.voucherNo}` }, trx);
      return (await this.load(trx, [id]))[0]!;
    });
  }

  async update(id: string, input: CashVoucherInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, [id]) : [];
      if (!before) throw notFound('Không tìm thấy phiếu.');
      await this.write(trx, input, actor, id);
      const [after] = await this.load(trx, [id]);
      const labels: Record<string, string> = { voucherNo: 'Số chứng từ', postingDate: 'Ngày hạch toán', partnerName: 'Đối tượng', reasonText: 'Lý do', person: 'Người nộp/nhận' };
      const diff = Object.keys(labels).filter((k) => String((before as unknown as Record<string, unknown>)[k] ?? '') !== String((after as unknown as Record<string, unknown>)[k] ?? '')).map((k) => `- ${labels[k]}: ${(before as unknown as Record<string, unknown>)[k]} → ${(after as unknown as Record<string, unknown>)[k]}`);
      if (JSON.stringify(before.lines.map(({ id: _i, ...l }) => l)) !== JSON.stringify(after!.lines.map(({ id: _i, ...l }) => l))) diff.push('- Đã sửa các dòng hạch toán.');
      await this.audit.record(auditActorOf(actor), { object: cashDocLabel(input.kind, input.method, input.bankPayMethod), action: 'edit', reference: `Số chứng từ: ${input.voucherNo}`, detail: diff.join('\n') || undefined }, trx);
      return after!;
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [v] = /^\d+$/.test(id) ? await this.load(trx, [id]) : [];
      if (!v) throw notFound('Không tìm thấy phiếu.');
      const count = await trx.selectFrom('stocktake').select('docNo').where('adjustVoucherId', '=', id).executeTakeFirst();
      if (count) throw conflict(`Phiếu này là phiếu xử lý chênh lệch của biên bản kiểm kê quỹ ${count.docNo}; xóa hoặc bỏ xử lý ở biên bản đó trước.`);
      await trx.deleteFrom('generalLedger').where('refType', '=', 'CASH_VOUCHER').where('refId', '=', id).execute();
      await trx.deleteFrom('cashVoucher').where('cashVoucherId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: cashDocLabel(v.kind, v.method, v.bankPayMethod), action: 'delete', reference: `Số chứng từ: ${v.voucherNo}` }, trx);
    });
  }

  /* ---------- Thu tiền khách hàng, trả tiền nhà cung cấp ---------- */

  async settleDocs(kind: CashKind, partnerId: string | null, asOf: string, range?: { from: string; to: string }): Promise<SettleDoc[]> {
    const rows = await this.debts.list(kind === 'receipt' ? 'receivable' : 'payable', asOf);
    return rows
      .filter((r) => partnerId === null || r.partnerId === partnerId)
      .flatMap((r) => r.docs.map((d) => ({ row: r, d })))
      .filter(({ d }) => d.outstanding > 0 && (d.docKind === 'salesVoucher' || d.docKind === 'purchaseVoucher' || d.docKind === 'opening'))
      .filter(({ d }) => !range || (d.voucherDate >= range.from && d.voucherDate <= range.to))
      .sort((a, b) => a.d.voucherDate.localeCompare(b.d.voucherDate) || a.d.voucherNo.localeCompare(b.d.voucherNo))
      .map(({ row, d }) => ({ id: d.id, docKind: d.docKind as SettleDoc['docKind'], docId: d.docId, partnerId: row.partnerId, partnerCode: row.code, partnerName: row.name, voucherDate: d.voucherDate, voucherNo: d.voucherNo, invoiceNo: d.invoiceNo, invoiceDate: d.invoiceDate, description: d.description ?? '', dueDate: d.dueDate, amount: d.amount, outstanding: d.outstanding, paymentTerm: d.paymentTerm ?? '', employeeId: d.employeeId ?? null }));
  }

  private async partner(id: string) {
    const p = await this.db.selectFrom('accountObject').select(['accountObjectId', 'objectCode', 'objectName', 'address']).where('accountObjectId', '=', id).executeTakeFirst();
    if (!p) throw notFound('Không tìm thấy đối tượng.');
    return p;
  }

  private settleInput(args: { kind: CashKind; method: CashMethod; bankPayMethod: BankPayMethod | null; partner: { id: string; name: string; address: string }; date: string; total: number; employeeId: string | null; items: { docKind: 'salesVoucher' | 'purchaseVoucher' | 'opening'; docId: string; voucherNo: string; amount: number; discount: number }[]; voucherNo: string }): CashVoucherInput {
    const receipt = args.kind === 'receipt';
    const debtAccount = receipt ? '131' : '331';
    const line = (description: string, amount: number) => ({ ...createEmptyCashLine(), description, debitAccount: receipt ? cashAccountOf(args.method) : debtAccount, creditAccount: receipt ? debtAccount : cashAccountOf(args.method), amount, partnerId: args.partner.id });
    const paid = args.items.filter((i) => i.amount > 0);
    const lines = paid.map((i) => line(`${receipt ? 'Thu tiền khách hàng' : 'Trả tiền nhà cung cấp'} theo ${i.voucherNo}`, i.amount));
    const allocated = paid.reduce((s, i) => s + i.amount, 0);
    if (args.total > allocated) lines.push(line(receipt ? 'Khách hàng trả trước' : 'Trả trước nhà cung cấp', args.total - allocated));
    const bankPayMethod = args.method === 'bank' && !receipt ? (args.bankPayMethod ?? 'transfer') : null;
    return cashVoucherSchema.parse({
      ...emptyCashVoucherExtras(), bankPayMethod, kind: args.kind, method: args.method, bankAccountId: null, voucherNo: args.voucherNo, postingDate: args.date, voucherDate: args.date, partnerId: args.partner.id, partnerName: args.partner.name, address: args.partner.address,
      reason: 'other', reasonText: receipt ? 'Thu tiền khách hàng' : 'Trả tiền nhà cung cấp', employeeId: args.employeeId, lines, settlements: paid.map((i) => ({ docKind: i.docKind, docId: i.docId, amount: i.amount, discount: i.discount })),
    });
  }

  async settle(input: SettleInput, actor: Actor): Promise<CashVoucher> {
    const partner = await this.partner(input.partnerId);
    const bankPayMethod = input.method === 'bank' && input.kind === 'payment' ? (input.bankPayMethod ?? 'transfer') : null;
    const voucherNo = await this.nextNumber(input.kind, input.method, bankPayMethod);
    return this.create(this.settleInput({ ...input, bankPayMethod, partner: { id: partner.accountObjectId, name: partner.objectName, address: partner.address ?? '' }, voucherNo }), actor);
  }

  /** "Thu tiền khách hàng hàng loạt": mỗi khách hàng một phiếu thu [GIẢ ĐỊNH]. */
  async settleBatch(input: SettleBatchInput, actor: Actor): Promise<CashVoucher[]> {
    const groups = new Map<string, typeof input.items>();
    for (const item of input.items.filter((i) => i.amount > 0)) groups.set(item.partnerId, [...(groups.get(item.partnerId) ?? []), item]);
    if (groups.size === 0) throw badRequest('Chưa có hóa đơn nào được thu.');
    const out: CashVoucher[] = [];
    for (const [partnerId, items] of groups) out.push(await this.settle({ kind: 'receipt', method: input.method, bankPayMethod: null, partnerId, date: input.date, total: items.reduce((s, i) => s + i.amount, 0), employeeId: input.employeeId, items }, actor));
    return out;
  }

  /** Khoản thuế, bảo hiểm phải nộp: chưa có sổ cái thuế, bảng lương nên để trống [XÁC NHẬN 07/12/2026]. */
  async liabilities(_kind: LiabilityKind): Promise<CashLiability[]> {
    return [];
  }

  async importTaxDocs(): Promise<ImportTaxDoc[]> {
    return [];
  }

  async payLiabilities(input: PayLiabilitiesInput, actor: Actor): Promise<CashVoucher> {
    const paid = input.items.filter((i) => i.amount > 0);
    if (paid.length === 0) throw badRequest('Chưa chọn khoản nào để nộp.');
    const tax = input.kind === 'tax';
    const bankPayMethod = input.method === 'bank' ? (input.bankPayMethod ?? 'transfer') : null;
    const voucherNo = await this.nextNumber('payment', input.method, bankPayMethod);
    return this.create(cashVoucherSchema.parse({
      ...emptyCashVoucherExtras(), bankPayMethod, kind: 'payment', method: input.method, bankAccountId: null, voucherNo, postingDate: input.date, voucherDate: input.date, reason: tax ? 'taxPayment' : 'insurancePayment', reasonText: tax ? 'Nộp thuế' : 'Nộp bảo hiểm',
      lines: paid.map((i) => ({ ...createEmptyCashLine(), description: `Nộp ${i.name}`, debitAccount: i.account, creditAccount: cashAccountOf(input.method), amount: i.amount })), settlements: [],
    }), actor);
  }

  /* ---------- Chuyển tiền nội bộ ---------- */

  private async loadTransfers(db: Conn, ids: string[]): Promise<BankTransfer[]> {
    if (!ids.length) return [];
    const heads = await db.selectFrom('cashVoucher').selectAll().where('cashVoucherId', 'in', ids).where('docType', '=', 'INTERNAL_TRANSFER').execute();
    const lines = heads.length ? await db.selectFrom('cashVoucherLine').selectAll().where('cashVoucherId', 'in', heads.map((h) => h.cashVoucherId)).orderBy('sortOrder').execute() : [];
    const linesOf = groupBy(lines, (l) => l.cashVoucherId);
    return heads.map((h) => {
      const own = linesOf.get(h.cashVoucherId) ?? [];
      return { id: h.cashVoucherId, transferNo: h.docNo, postingDate: h.postingDate, voucherDate: h.docDate, fromAccountId: h.fundId, toAccountId: own[0]?.bankFundId ?? null, reason: h.description ?? '', referenceNote: h.referenceNote ?? '', currencyCode: h.currencyCode, exchangeRate: h.exchangeRate, lines: own.map((l) => ({ id: l.lineId, description: l.description ?? '', debitAccount: l.debitAccount, creditAccount: l.creditAccount, amount: l.amountOc, project: l.project ?? '' })) };
    });
  }

  async getTransfer(id: string): Promise<BankTransfer> {
    const [t] = /^\d+$/.test(id) ? await this.loadTransfers(this.db, [id]) : [];
    if (!t) throw notFound('Không tìm thấy phiếu chuyển tiền.');
    return t;
  }

  transferNextNo() {
    return nextNumber(this.db, 'CTNB', 4, 773, [{ table: 'cash_voucher', column: 'doc_no' }]);
  }

  private async writeTransfer(trx: Trx, input: TransferInput, actor: Actor, id: string | null): Promise<string> {
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.reason.trim()) throw badRequest('Nhập lý do chuyển.');
    if (input.fromAccountId === input.toAccountId) throw badRequest('Tài khoản chuyển đi và chuyển đến phải khác nhau.');
    const funds = await trx.selectFrom('fundAccount').select(['fundId', 'accountNo']).where('fundId', 'in', [input.fromAccountId, input.toAccountId]).where('fundType', '=', 'BANK').execute();
    if (funds.length !== 2) throw badRequest('Tài khoản ngân hàng không còn tồn tại.');
    const dup = await trx.selectFrom('cashVoucher').select('cashVoucherId').where('docType', '=', 'INTERNAL_TRANSFER').where(sql<boolean>`lower(doc_no) = ${input.transferNo.toLocaleLowerCase('vi')}`).$if(!!id, (q) => q.where('cashVoucherId', '<>', id!)).executeTakeFirst();
    if (dup) throw conflict(`Số chứng từ "${input.transferNo}" đã tồn tại.`);
    const rate = input.exchangeRate;
    const total = input.lines.reduce((s, l) => s + l.amount, 0);
    const values = { docType: 'INTERNAL_TRANSFER', docNo: input.transferNo, postingDate: input.postingDate, docDate: input.voucherDate, fundId: input.fromAccountId, reasonCode: 'INTERNAL_TRANSFER', description: input.reason || null, referenceNote: input.referenceNote || null, currencyCode: input.currencyCode, exchangeRate: rate, totalAmountOc: total, totalAmount: Math.round(total * rate) };
    if (id) {
      await trx.updateTable('cashVoucher').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('cashVoucherId', '=', id).execute();
      await trx.deleteFrom('cashVoucherLine').where('cashVoucherId', '=', id).execute();
    } else id = (await trx.insertInto('cashVoucher').values({ ...values, isPosted: true, postedAt: new Date(), createdBy: actor.user.id }).returning('cashVoucherId').executeTakeFirstOrThrow()).cashVoucherId;
    await trx.insertInto('cashVoucherLine').values(input.lines.map((l, i) => ({ cashVoucherId: id!, sortOrder: i + 1, description: l.description || null, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: l.amount, amount: Math.round(l.amount * rate), bankFundId: input.toAccountId, project: l.project || null }))).execute();
    await replaceGl(trx, { refType: 'CASH_VOUCHER', refId: id!, postingDate: input.postingDate, docDate: input.voucherDate, docNo: input.transferNo, currencyCode: input.currencyCode },
      input.lines.map((l) => ({ debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: l.amount, amount: Math.round(l.amount * rate), description: l.description || input.reason, debitFundId: input.toAccountId, creditFundId: input.fromAccountId })));
    return id!;
  }

  async createTransfer(input: TransferInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.writeTransfer(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Chuyển tiền nội bộ', action: 'add', reference: `Số chứng từ: ${input.transferNo}` }, trx);
      return (await this.loadTransfers(trx, [id]))[0]!;
    });
  }

  async updateTransfer(id: string, input: TransferInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      if (!(/^\d+$/.test(id) && (await this.loadTransfers(trx, [id]))[0])) throw notFound('Không tìm thấy phiếu chuyển tiền.');
      await this.writeTransfer(trx, input, actor, id);
      await this.audit.record(auditActorOf(actor), { object: 'Chuyển tiền nội bộ', action: 'edit', reference: `Số chứng từ: ${input.transferNo}` }, trx);
      return (await this.loadTransfers(trx, [id]))[0]!;
    });
  }

  async removeTransfer(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [t] = /^\d+$/.test(id) ? await this.loadTransfers(trx, [id]) : [];
      if (!t) throw notFound('Không tìm thấy phiếu chuyển tiền.');
      await trx.deleteFrom('generalLedger').where('refType', '=', 'CASH_VOUCHER').where('refId', '=', id).execute();
      await trx.deleteFrom('cashVoucher').where('cashVoucherId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Chuyển tiền nội bộ', action: 'delete', reference: `Số chứng từ: ${t.transferNo}` }, trx);
    });
  }
}
