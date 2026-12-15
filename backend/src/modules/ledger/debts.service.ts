import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { DebtDoc, DebtKind, DebtRow } from '@foodland/shared';
import type { Db } from '@/db/client';
import { openingDateOf } from '@/common/period';
import { InjectDb } from '@/db/db.module';
import { toObject } from '../objects/objects.mapper';

type PartnerDoc = DebtDoc & { partnerId: string };
interface Sources {
  invoices: Map<string, PartnerDoc>;
  others: PartnerDoc[];
}

const blank = { invoiceDate: null, invoiceNo: '', dueDate: null } as const;
type Raw = Record<string, string | null>;
const num = (s: string | null | undefined) => Number(s ?? 0);

/**
 * Công nợ phải thu, phải trả tính từ chứng từ (không lưu riêng). Nợ phát sinh từ chứng từ chưa thu (trả) tiền; phiếu thu (chi),
 * hàng trả lại giảm trừ công nợ, đối trừ và bù trừ làm giảm hóa đơn; phần không gắn hóa đơn nào là "thu (trả) trước, giảm trừ khác".
 */
@Injectable()
export class DebtsService {
  constructor(@InjectDb() private readonly db: Db) {}

  private async raw(query: ReturnType<typeof sql>): Promise<Raw[]> {
    return (await (query as ReturnType<typeof sql<Raw>>).execute(this.db.withoutPlugins())).rows;
  }

  private async opening(kind: 'customer' | 'vendor', invoices: Sources['invoices'], others: Sources['others'], asOf: string) {
    const rows = await this.raw(sql`SELECT opening_id::text AS id, account_object_id::text AS partner_id, debit::text, credit::text, invoices FROM opening_balance WHERE kind = ${kind === 'customer' ? 'CUSTOMER' : 'VENDOR'} AND account_no LIKE ${kind === 'customer' ? '131%' : '331%'}`);
    const openingDate = await openingDateOf(this.db);
    for (const row of rows) {
      const list = (row.invoices as unknown as { id: string; date: string; docNo: string; dueDate: string | null; amount: number; outstanding: number; prepaid: number; employeeId: string | null }[]) ?? [];
      const vendor = kind === 'vendor';
      const docs: { id: string; docNo: string; date: string; invoiceNo: string; invoiceDate: string | null; dueDate: string | null; amount: number; owed: number; prepaid: number; employeeId: string | null }[] = list.map((v) => ({ id: v.id, docNo: v.docNo, date: v.date || openingDate, invoiceNo: v.docNo, invoiceDate: v.date || null, dueDate: v.dueDate, amount: Math.max(v.amount, v.outstanding), owed: v.outstanding, prepaid: v.prepaid, employeeId: v.employeeId }));
      const debit = num(row.debit);
      const credit = num(row.credit);
      const rest = (owed: number, prepaid: number) => ({ id: row.id!, docNo: 'OPN', date: openingDate, invoiceNo: '', invoiceDate: null, dueDate: null, amount: owed, owed, prepaid, employeeId: null });
      if (list.length === 0) docs.push(rest(vendor ? credit : debit, vendor ? debit : credit));
      else {
        const net = vendor ? credit - debit : debit - credit;
        const left = net - list.reduce((s, v) => s + v.outstanding - v.prepaid, 0);
        if (left !== 0) docs.push(rest(Math.max(left, 0), Math.max(-left, 0)));
      }
      for (const doc of docs) {
        if (doc.date > asOf) continue;
        const base = { partnerId: row.partner_id!, docKind: 'opening' as const, docId: doc.id, postingDate: doc.date, voucherDate: doc.date, voucherNo: doc.docNo, invoiceNo: doc.invoiceNo, invoiceDate: doc.invoiceDate, dueDate: doc.dueDate, status: 'normal' as const, description: 'Số dư đầu kỳ', employeeId: doc.employeeId };
        if (doc.owed > 0) invoices.set(doc.id, { ...base, id: doc.id, amount: doc.amount, settled: doc.amount - doc.owed, outstanding: doc.owed, other: 0, balance: doc.owed });
        if (doc.prepaid > 0) others.push({ ...base, id: `${doc.id}-prepaid`, amount: 0, settled: 0, outstanding: 0, other: doc.prepaid, balance: -doc.prepaid });
      }
    }
  }

  private async cash(receivable: boolean, invoices: Sources['invoices'], asOf: string): Promise<PartnerDoc[]> {
    const rows = await this.raw(sql`
      SELECT v.cash_voucher_id::text AS id, v.doc_no, v.posting_date::text AS posting_date, v.doc_date::text AS doc_date, COALESCE(v.description, '') AS description, v.account_object_id::text AS vpartner,
             l.account_object_id::text AS lpartner, l.amount::text, l.discount_amount::text AS discount, l.settle_sales_voucher_id::text AS ssv, l.settle_purchase_voucher_id::text AS spv, l.extra->>'openingDocId' AS opening_doc,
             (CASE WHEN ${receivable} THEN l.credit_account LIKE '131%' ELSE l.debit_account LIKE '331%' END)::text AS mine
      FROM cash_voucher v JOIN cash_voucher_line l ON l.cash_voucher_id = v.cash_voucher_id
      WHERE v.is_posted AND v.posting_date <= ${asOf} AND v.doc_type IN (${receivable ? sql`'CASH_RECEIPT','BANK_RECEIPT'` : sql`'CASH_PAYMENT','BANK_PAYMENT'`}) ORDER BY v.cash_voucher_id, l.sort_order`);
    const out: PartnerDoc[] = [];
    const byVoucher = new Map<string, Raw[]>();
    for (const r of rows) byVoucher.set(r.id!, [...(byVoucher.get(r.id!) ?? []), r]);
    for (const [id, lines] of byVoucher) {
      const head = lines[0]!;
      const toPartner = new Map<string, number>();
      let applied = 0;
      for (const l of lines) {
        if (l.mine === 'true') {
          const partner = l.lpartner ?? l.vpartner;
          if (partner) toPartner.set(partner, (toPartner.get(partner) ?? 0) + num(l.amount));
        }
        const docId = receivable ? l.ssv : l.spv;
        const target = docId ?? l.opening_doc;
        if (target) {
          const doc = invoices.get(target);
          if (doc) {
            const value = num(l.amount) + num(l.discount);
            doc.settled += value;
            doc.outstanding -= value;
            doc.balance -= value;
          }
          applied += num(l.amount);
        }
      }
      for (const [partnerId, total] of toPartner) {
        const rest = total - applied;
        applied = 0;
        if (rest <= 0) continue;
        out.push({ ...blank, id: `${id}:${partnerId}`, partnerId, docKind: 'cashVoucher', docId: id, postingDate: head.posting_date!, voucherDate: head.doc_date!, voucherNo: head.doc_no!, description: head.description ?? '', amount: 0, settled: 0, outstanding: 0, other: rest, balance: -rest, status: 'normal' });
      }
    }
    return out;
  }

  private async returns(receivable: boolean, invoices: Sources['invoices'], asOf: string): Promise<PartnerDoc[]> {
    const out: PartnerDoc[] = [];
    const head = receivable
      ? await this.raw(sql`SELECT r.sales_return_id::text AS id, r.account_object_id::text AS partner, COALESCE(r.posting_date, (r.extra->>'postingDate')::date)::text AS posting_date, COALESCE(r.doc_date, (r.extra->>'voucherDate')::date)::text AS doc_date, COALESCE(r.doc_no, '') AS no, r.total_payment::text AS total FROM sales_return r WHERE r.settlement_method = 'OFFSET_DEBT' AND COALESCE(r.posting_date, (r.extra->>'postingDate')::date) <= ${asOf}`)
      : await this.raw(sql`SELECT r.purchase_return_id::text AS id, r.account_object_id::text AS partner, COALESCE(r.posting_date, (r.extra->>'postingDate')::date)::text AS posting_date, COALESCE(r.doc_date, (r.extra->>'voucherDate')::date)::text AS doc_date, COALESCE(r.doc_no, (SELECT doc_no FROM stock_issue WHERE purchase_return_id = r.purchase_return_id LIMIT 1), '') AS no, r.total_payment::text AS total FROM purchase_return r WHERE r.settlement_method = 'OFFSET_DEBT' AND COALESCE(r.posting_date, (r.extra->>'postingDate')::date) <= ${asOf}`);
    const lines = receivable
      ? await this.raw(sql`SELECT sales_return_id::text AS rid, sales_voucher_line_id::text AS source_line, (SELECT sales_voucher_id::text FROM sales_voucher_line s WHERE s.line_id = l.sales_voucher_line_id) AS source_voucher, (amount - discount_amount + vat_amount)::text AS value FROM sales_return_line l`)
      : await this.raw(sql`SELECT purchase_return_id::text AS rid, purchase_voucher_line_id::text AS source_line, (SELECT purchase_voucher_id::text FROM purchase_voucher_line s WHERE s.line_id = l.purchase_voucher_line_id) AS source_voucher, (amount + vat_amount)::text AS value FROM purchase_return_line l`);
    for (const r of head) {
      let applied = 0;
      for (const l of lines.filter((x) => x.rid === r.id)) {
        const doc = l.source_voucher ? invoices.get(l.source_voucher) : undefined;
        if (!doc) continue;
        const value = num(l.value);
        doc.settled += value;
        doc.outstanding -= value;
        doc.balance -= value;
        applied += value;
      }
      const rest = num(r.total) - applied;
      if (rest !== 0) out.push({ ...blank, id: r.id!, partnerId: r.partner!, docKind: receivable ? 'salesReturn' : 'purchaseReturn', docId: r.id!, postingDate: r.posting_date!, voucherDate: r.doc_date!, voucherNo: r.no!, amount: 0, settled: 0, outstanding: 0, other: rest, balance: -rest, status: 'normal' });
    }
    return out;
  }

  private async sources(kind: DebtKind, asOf: string): Promise<Sources> {
    const receivable = kind === 'receivable';
    const invoices: Sources['invoices'] = new Map();
    const rows = receivable
      ? await this.raw(sql`SELECT v.sales_voucher_id::text AS id, v.account_object_id::text AS partner, COALESCE(v.posting_date, (v.extra->>'postingDate')::date)::text AS posting_date, COALESCE(v.doc_date, (v.extra->>'voucherDate')::date)::text AS voucher_date,
          COALESCE(NULLIF(v.voucher_no, ''), v.cash_no, '') AS no, i.invoice_no, i.invoice_date::text, v.due_date::text, v.total_payment::text AS amount, COALESCE(v.description, '') AS description, COALESCE(v.payment_term, '') AS term, v.employee_id::text AS employee
          FROM sales_voucher v LEFT JOIN invoice i ON i.invoice_id = v.invoice_id WHERE v.payment_status = 'UNPAID' AND v.is_posted AND COALESCE(v.posting_date, (v.extra->>'postingDate')::date) <= ${asOf}`)
      : await this.raw(sql`SELECT v.purchase_voucher_id::text AS id, v.account_object_id::text AS partner, COALESCE(v.voucher_posting_date, v.posting_date)::text AS posting_date, COALESCE(v.voucher_date, v.doc_date)::text AS voucher_date,
          COALESCE(v.voucher_no, v.doc_no, '') AS no, i.invoice_no, i.invoice_date::text, v.due_date::text, v.total_payment::text AS amount, COALESCE(v.description, '') AS description, COALESCE(v.payment_term, '') AS term, v.employee_id::text AS employee
          FROM purchase_voucher v LEFT JOIN invoice i ON i.invoice_id = v.purchase_invoice_id WHERE v.payment_status = 'UNPAID' AND v.is_posted AND COALESCE(v.voucher_posting_date, v.posting_date) <= ${asOf}`);
    for (const v of rows) {
      const amount = num(v.amount);
      invoices.set(v.id!, { id: v.id!, partnerId: v.partner!, docKind: receivable ? 'salesVoucher' : 'purchaseVoucher', docId: v.id!, postingDate: v.posting_date!, voucherDate: v.voucher_date!, voucherNo: v.no!, invoiceDate: v.invoice_no ? (v.invoice_date ?? null) : null, invoiceNo: v.invoice_no ?? '', dueDate: v.due_date ?? null, amount, settled: 0, outstanding: amount, other: 0, balance: amount, status: 'normal', description: v.description ?? '', paymentTerm: v.term ?? '', employeeId: v.employee ?? null });
    }
    const others: Sources['others'] = [];
    await this.opening(receivable ? 'customer' : 'vendor', invoices, others, asOf);
    others.push(...(await this.cash(receivable, invoices, asOf)));
    others.push(...(await this.returns(receivable, invoices, asOf)));
    // Đối trừ: phần thu (trả) trước trừ vào hóa đơn còn nợ của cùng đối tượng.
    const offsets = await this.raw(sql`SELECT l.payment_doc_id, l.debt_doc_id, l.amount::text FROM debt_offset_line l JOIN debt_offset o ON o.offset_id = l.offset_id WHERE o.kind = ${receivable ? 'RECEIVABLE' : 'PAYABLE'} AND o.offset_date <= ${asOf}`);
    for (const l of offsets) {
      const doc = invoices.get(l.debt_doc_id!);
      const payment = others.find((o) => o.id === l.payment_doc_id);
      if (!doc || !payment) continue;
      const a = num(l.amount);
      doc.settled += a; doc.outstanding -= a; doc.balance -= a; doc.offsetDone = (doc.offsetDone ?? 0) + a;
      payment.other -= a; payment.balance += a; payment.offsetDone = (payment.offsetDone ?? 0) + a;
    }
    for (let i = others.length - 1; i >= 0; i--) if (others[i]!.other <= 0 && others[i]!.offsetDone) others.splice(i, 1);
    // Bù trừ công nợ: giảm hóa đơn ở cả hai bên.
    const nettings = await this.raw(sql`SELECT l.doc_id, l.amount::text FROM debt_netting_line l JOIN debt_netting n ON n.netting_id = l.netting_id WHERE l.side = ${receivable ? 'R' : 'P'} AND n.doc_date <= ${asOf}`);
    for (const l of nettings) {
      const doc = invoices.get(l.doc_id!);
      if (!doc) continue;
      const a = num(l.amount);
      doc.settled += a; doc.outstanding -= a; doc.balance -= a;
    }
    return { invoices, others };
  }

  /** Công nợ tính đến hết ngày `asOf`; chỉ liệt kê đối tượng còn số dư. */
  async list(kind: DebtKind, asOf: string): Promise<DebtRow[]> {
    const { invoices, others } = await this.sources(kind, asOf);
    const byPartner = new Map<string, DebtDoc[]>();
    for (const doc of [...invoices.values(), ...others]) {
      const { partnerId, ...rest } = doc;
      byPartner.set(partnerId, [...(byPartner.get(partnerId) ?? []), rest]);
    }
    if (byPartner.size === 0) return [];
    const partners = await this.db.selectFrom('accountObject').selectAll().where('accountObjectId', 'in', [...byPartner.keys()]).execute();
    const rows: DebtRow[] = [];
    for (const p of partners) {
      const o = toObject(p, false);
      const docs = byPartner.get(p.accountObjectId)!.sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.voucherNo.localeCompare(b.voucherNo));
      const invoiceOutstanding = docs.reduce((s, d) => s + d.outstanding, 0);
      const other = docs.reduce((s, d) => s + d.other, 0);
      const row: DebtRow = {
        partnerId: p.accountObjectId, code: o.code, name: o.name, invoiceOutstanding, other, balance: invoiceOutstanding - other, address: o.address, taxCode: o.taxCode,
        phone: o.isOrganization ? o.phone : o.landline, mobile: o.isOrganization ? '' : o.phone, fax: o.fax, email: o.email, contactName: o.contactName, contactMobile: o.contactMobile, contactEmail: o.contactEmail,
        province: o.province, ward: o.ward, groupCodes: o.groupCodes, docs,
      };
      if (row.balance !== 0 || row.invoiceOutstanding !== 0) rows.push(row);
    }
    return rows.sort((a, b) => a.code.localeCompare(b.code));
  }
}
