import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import type { CollectionDrive, DebtDoc, DebtKind, DebtNetting, DebtNettingLine, DebtOffset, DebtOffsetLine, OffsetCandidates, OffsetPartnerRow, OffsetPreview } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, notFound } from '@/common/errors';
import { assertOwnCustomer } from '@/common/ownership';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { replaceGl } from '../inventory/gl';
import { DebtsService } from './debts.service';

type Trx = Transaction<DB>;
export interface AmountOf { docId: string; amount: number }

const amountOf = z.object({ docId: z.string().min(1), amount: z.number().min(0) });
export const offsetCreateSchema = z.object({ kind: z.enum(['receivable', 'payable']), partnerId: z.string().regex(/^\d+$/), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), payments: z.array(amountOf), debts: z.array(amountOf) });
export const offsetCommitSchema = z.object({ kind: z.enum(['receivable', 'payable']), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), partnerIds: z.array(z.string().regex(/^\d+$/)) });
export const nettingSchema = z.object({ partnerId: z.string().regex(/^\d+$/), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), description: z.string().max(500).default(''), receivables: z.array(amountOf), payables: z.array(amountOf) });
export const driveSchema = z.object({ name: z.string().trim().min(1, 'Tên đợt thu nợ không được để trống.').max(255), fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), totalDebt: z.number().min(0).default(0), targetPercent: z.number().min(0).max(100).default(0), targetAmount: z.number().min(0).default(0), note: z.string().max(500).default('') });
export type NettingInput = z.infer<typeof nettingSchema>;
export type DriveInput = z.infer<typeof driveSchema>;

const oldestFirst = (a: DebtDoc, b: DebtDoc) => a.voucherDate.localeCompare(b.voucherDate) || a.voucherNo.localeCompare(b.voucherNo);
const total = (list: { amount: number }[]) => list.reduce((s, x) => s + x.amount, 0);
const candidatesOf = (docs: DebtDoc[]): OffsetCandidates => ({ payments: docs.filter((d) => d.other > 0).sort(oldestFirst), debts: docs.filter((d) => d.outstanding > 0).sort(oldestFirst) });

/** Ghép lần lượt chứng từ thanh toán cũ nhất với chứng từ công nợ cũ nhất cho tới khi hết số đối trừ. */
function pair(payments: { doc: DebtDoc; amount: number }[], debts: { doc: DebtDoc; amount: number }[]): DebtOffsetLine[] {
  const lines: DebtOffsetLine[] = [];
  const left = debts.map((d) => ({ ...d }));
  let index = 0;
  for (const payment of payments) {
    let rest = payment.amount;
    while (rest > 0 && index < left.length) {
      const debt = left[index]!;
      const part = Math.min(rest, debt.amount);
      if (part > 0) {
        lines.push({ id: `${payment.doc.id}>${debt.doc.id}`, paymentDocId: payment.doc.id, paymentKind: payment.doc.docKind, paymentDate: payment.doc.voucherDate, paymentNo: payment.doc.voucherNo, debtDocId: debt.doc.id, debtKind: debt.doc.docKind, debtDate: debt.doc.voucherDate, debtNo: debt.doc.voucherNo, invoiceNo: debt.doc.invoiceNo, amount: part });
        debt.amount -= part;
        rest -= part;
      }
      if (debt.amount <= 0) index++;
    }
  }
  return lines;
}

function autoAmounts(c: OffsetCandidates) {
  const target = Math.min(c.payments.reduce((s, d) => s + d.other, 0), c.debts.reduce((s, d) => s + d.outstanding, 0));
  const take = (docs: DebtDoc[], remain: (d: DebtDoc) => number) => {
    let left = target;
    return docs.flatMap((doc) => {
      const part = Math.min(remain(doc), left);
      left -= part;
      return part > 0 ? [{ doc, amount: part }] : [];
    });
  };
  return { payments: take(c.payments, (d) => d.other), debts: take(c.debts, (d) => d.outstanding) };
}

/** Đối trừ chứng từ, bù trừ công nợ và đợt thu nợ. */
@Injectable()
export class OffsetsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly debts: DebtsService,
    private readonly audit: AuditService,
  ) {}

  async candidates(kind: DebtKind, partnerId: string, asOf: string, actor?: Actor): Promise<OffsetCandidates> {
    const rows = await this.debts.list(kind, asOf, actor);
    return candidatesOf(rows.find((r) => r.partnerId === partnerId)?.docs ?? []);
  }

  async partners(kind: DebtKind, asOf: string, actor?: Actor): Promise<OffsetPartnerRow[]> {
    const rows = await this.debts.list(kind, asOf, actor);
    return rows.map((row) => {
      const c = candidatesOf(row.docs);
      return { partnerId: row.partnerId, code: row.code, name: row.name, groupCodes: row.groupCodes, taxCode: row.taxCode, address: row.address, paymentTotal: c.payments.reduce((s, d) => s + d.other, 0), debtTotal: c.debts.reduce((s, d) => s + d.outstanding, 0) };
    }).filter((r) => r.paymentTotal > 0 && r.debtTotal > 0);
  }

  private async record(trx: Trx, kind: DebtKind, partnerId: string, date: string, lines: DebtOffsetLine[], actor: Actor) {
    const offset = await trx.insertInto('debtOffset').values({ kind: kind === 'receivable' ? 'RECEIVABLE' : 'PAYABLE', accountObjectId: partnerId, offsetDate: date, createdBy: actor.user.id }).returning('offsetId').executeTakeFirstOrThrow();
    await trx.insertInto('debtOffsetLine').values(lines.map((l) => ({ offsetId: offset.offsetId, paymentDocId: l.paymentDocId, paymentKind: l.paymentKind, paymentDate: l.paymentDate, paymentNo: l.paymentNo, debtDocId: l.debtDocId, debtKind: l.debtKind, debtDate: l.debtDate, debtNo: l.debtNo, invoiceNo: l.invoiceNo, amount: l.amount }))).execute();
    return offset.offsetId;
  }

  /** Đối trừ một đối tượng theo số tiền người dùng chọn cho từng chứng từ. */
  async create(kind: DebtKind, partnerId: string, date: string, payments: AmountOf[], debts: AmountOf[], actor: Actor): Promise<DebtOffset> {
    const candidates = await this.candidates(kind, partnerId, date);
    const resolve = (list: AmountOf[], pool: DebtDoc[], remain: (d: DebtDoc) => number, label: string) => list.filter((x) => x.amount > 0).map((x) => {
      const doc = pool.find((d) => d.id === x.docId);
      if (!doc) throw badRequest(`Không tìm thấy ${label} cần đối trừ.`);
      if (x.amount > remain(doc) + 1e-9) throw badRequest(`${label} ${doc.voucherNo}: số đối trừ vượt số còn lại.`);
      return { doc, amount: x.amount };
    });
    const p = resolve(payments, candidates.payments, (d) => d.other, 'Chứng từ thanh toán');
    const d = resolve(debts, candidates.debts, (x) => x.outstanding, 'Chứng từ công nợ');
    if (!p.length || !d.length) throw badRequest('Chọn chứng từ thanh toán và chứng từ công nợ cần đối trừ.');
    if (total(p) !== total(d)) throw badRequest('Tổng số đối trừ của chứng từ thanh toán phải bằng tổng số đối trừ của chứng từ công nợ.');
    const lines = pair(p, d);
    return this.db.transaction().execute(async (trx) => {
      const id = await this.record(trx, kind, partnerId, date, lines, actor);
      await this.audit.record(auditActorOf(actor), { object: 'Đối trừ chứng từ', action: 'add', reference: `Đối tượng: ${partnerId}`, detail: `Số tiền ${total(lines)}` }, trx);
      return { id, kind, partnerId, offsetDate: date, lines };
    });
  }

  async preview(kind: DebtKind, partnerIds: string[], date: string): Promise<OffsetPreview[]> {
    const rows = await this.debts.list(kind, date);
    return partnerIds.flatMap((id) => {
      const row = rows.find((r) => r.partnerId === id);
      if (!row) return [];
      const c = candidatesOf(row.docs);
      const auto = autoAmounts(c);
      const pairs = pair(auto.payments, auto.debts);
      return [{ partnerId: id, code: row.code, name: row.name, paymentBefore: c.payments.reduce((s, d) => s + d.other, 0), paymentOffset: total(pairs), debtBefore: c.debts.reduce((s, d) => s + d.outstanding, 0), debtOffset: total(pairs), pairs }];
    });
  }

  /** Lưu kết quả đối trừ tự động của các đối tượng đã chọn (tính lại tại thời điểm lưu). */
  async commit(kind: DebtKind, date: string, partnerIds: string[], actor: Actor): Promise<number> {
    const fresh = await this.preview(kind, partnerIds, date);
    return this.db.transaction().execute(async (trx) => {
      let count = 0;
      for (const p of fresh) {
        if (!p.pairs.length) continue;
        await this.record(trx, kind, p.partnerId, date, p.pairs, actor);
        count++;
      }
      await this.audit.record(auditActorOf(actor), { object: 'Đối trừ chứng từ', action: 'add', reference: `${count} đối tượng`, detail: `Ngày ${date}` }, trx);
      return count;
    });
  }

  async lines(kind: DebtKind, partnerId: string, actor?: Actor) {
    if (actor && kind === 'receivable') await assertOwnCustomer(this.db, actor, partnerId);
    const rows = await sql<Record<string, string>>`
      SELECT l.line_id::text AS id, o.offset_id::text AS offset_id, o.offset_date::text AS offset_date, l.payment_doc_id, l.payment_kind, l.payment_date::text AS payment_date, l.payment_no, l.debt_doc_id, l.debt_kind, l.debt_date::text AS debt_date, l.debt_no, l.invoice_no, l.amount::text
      FROM debt_offset_line l JOIN debt_offset o ON o.offset_id = l.offset_id WHERE o.kind = ${kind === 'receivable' ? 'RECEIVABLE' : 'PAYABLE'} AND o.account_object_id = ${partnerId} ORDER BY o.offset_date DESC, l.line_id`.execute(this.db.withoutPlugins());
    return rows.rows.map((r) => ({ id: r.id!, offsetId: r.offset_id!, offsetDate: r.offset_date!, paymentDocId: r.payment_doc_id!, paymentKind: r.payment_kind as DebtDoc['docKind'], paymentDate: r.payment_date!, paymentNo: r.payment_no!, debtDocId: r.debt_doc_id!, debtKind: r.debt_kind as DebtDoc['docKind'], debtDate: r.debt_date!, debtNo: r.debt_no!, invoiceNo: r.invoice_no!, amount: Number(r.amount) }));
  }

  async remove(kind: DebtKind, lineIds: string[], actor: Actor): Promise<number> {
    const ids = lineIds.filter((i) => /^\d+$/.test(i));
    if (!ids.length) return 0;
    return this.db.transaction().execute(async (trx) => {
      const gone = await trx.deleteFrom('debtOffsetLine').where('lineId', 'in', ids).where('offsetId', 'in', trx.selectFrom('debtOffset').select('offsetId').where('kind', '=', kind === 'receivable' ? 'RECEIVABLE' : 'PAYABLE')).returning('lineId').execute();
      await sql`DELETE FROM debt_offset o WHERE NOT EXISTS (SELECT 1 FROM debt_offset_line l WHERE l.offset_id = o.offset_id)`.execute(trx);
      await this.audit.record(auditActorOf(actor), { object: 'Bỏ đối trừ chứng từ', action: 'delete', reference: `${gone.length} dòng` }, trx);
      return gone.length;
    });
  }

  async nettingPartners(asOf: string, actor?: Actor) {
    const [receivable, payable] = await Promise.all([this.debts.list('receivable', asOf, actor), this.debts.list('payable', asOf)]);
    const map = new Map<string, { id: string; code: string; name: string; receivable: number; payable: number }>();
    for (const r of receivable) map.set(r.partnerId, { id: r.partnerId, code: r.code, name: r.name, receivable: r.invoiceOutstanding, payable: 0 });
    for (const r of payable) map.set(r.partnerId, { ...(map.get(r.partnerId) ?? { id: r.partnerId, code: r.code, name: r.name, receivable: 0 }), payable: r.invoiceOutstanding });
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
  }

  async nettingDocs(partnerId: string, asOf: string, actor?: Actor) {
    const [r, p] = await Promise.all([this.candidates('receivable', partnerId, asOf, actor), this.candidates('payable', partnerId, asOf)]);
    return { receivables: r.debts, payables: p.debts };
  }

  async netting(input: NettingInput, actor: Actor): Promise<DebtNetting> {
    const partner = await this.db.selectFrom('accountObject').select(['objectCode', 'objectName']).where('accountObjectId', '=', input.partnerId).executeTakeFirst();
    if (!partner) throw notFound('Không tìm thấy đối tượng.');
    const docs = await this.nettingDocs(input.partnerId, input.date);
    const resolve = (list: AmountOf[], pool: DebtDoc[], label: string): DebtNettingLine[] => list.filter((x) => x.amount > 0).map((x) => {
      const doc = pool.find((d) => d.id === x.docId);
      if (!doc) throw badRequest(`Không tìm thấy chứng từ ${label}.`);
      if (x.amount > doc.outstanding + 1e-9) throw badRequest(`Chứng từ ${doc.voucherNo}: số bù trừ vượt số còn nợ.`);
      return { docId: doc.id, docKind: doc.docKind, docDate: doc.voucherDate, docNo: doc.voucherNo, invoiceNo: doc.invoiceNo, amount: x.amount };
    });
    const receivables = resolve(input.receivables, docs.receivables, 'phải thu');
    const payables = resolve(input.payables, docs.payables, 'phải trả');
    if (!receivables.length || !payables.length) throw badRequest('Chọn chứng từ phải thu và chứng từ phải trả cần bù trừ.');
    if (total(receivables) !== total(payables)) throw badRequest('Tổng số bù trừ của chứng từ phải thu phải bằng tổng số bù trừ của chứng từ phải trả.');
    const voucherNo = await nextNumber(this.db, 'BT', 5, 0, [{ table: 'debt_netting', column: 'voucher_no' }, { table: 'cash_voucher', column: 'doc_no' }]);
    const description = input.description || `Bù trừ công nợ với ${partner.objectName}`;
    return this.db.transaction().execute(async (trx) => {
      const amount = total(receivables);
      const { nettingId } = await trx.insertInto('debtNetting').values({ voucherNo, accountObjectId: input.partnerId, docDate: input.date, description, amount, createdBy: actor.user.id }).returning('nettingId').executeTakeFirstOrThrow();
      await trx.insertInto('debtNettingLine').values([...receivables.map((l) => ({ ...l, side: 'R' })), ...payables.map((l) => ({ ...l, side: 'P' }))].map((l) => ({ nettingId, side: l.side, docId: l.docId, docKind: l.docKind, docDate: l.docDate, docNo: l.docNo, invoiceNo: l.invoiceNo, amount: l.amount }))).execute();
      // Bút toán Nợ 331 / Có 131.
      await replaceGl(trx, { refType: 'DEBT_NETTING', refId: nettingId, postingDate: input.date, docDate: input.date, docNo: voucherNo, currencyCode: 'VND' }, [{ debitAccount: '331', creditAccount: '131', amountOc: amount, amount, description, accountObjectId: input.partnerId }]);
      await this.audit.record(auditActorOf(actor), { object: 'Bù trừ công nợ', action: 'add', reference: `Số: ${voucherNo}`, detail: `Số tiền ${amount}` }, trx);
      return { id: nettingId, voucherNo, partnerId: input.partnerId, partnerCode: partner.objectCode, partnerName: partner.objectName, date: input.date, description, receivables, payables, amount };
    });
  }

  async totalReceivable(asOf: string, actor?: Actor): Promise<number> {
    return (await this.debts.list('receivable', asOf, actor)).reduce((s, r) => s + Math.max(r.balance, 0), 0);
  }

  async createDrive(input: DriveInput, actor: Actor): Promise<CollectionDrive> {
    if (input.toDate < input.fromDate) throw badRequest('Đến ngày phải sau hoặc bằng Từ ngày.');
    const dup = await this.db.selectFrom('collectionDrive').select('driveId').where(sql<boolean>`lower(name) = ${input.name.toLocaleLowerCase('vi')}`).executeTakeFirst();
    if (dup) throw badRequest(`Đã có đợt thu nợ "${input.name}".`);
    const row = await this.db.insertInto('collectionDrive').values({ name: input.name, fromDate: input.fromDate, toDate: input.toDate, totalDebt: input.totalDebt, targetPercent: input.targetPercent, targetAmount: input.targetAmount, note: input.note || null, createdBy: actor.user.id }).returning(['driveId', 'createdAt']).executeTakeFirstOrThrow();
    return { ...input, id: row.driveId, createdAt: row.createdAt.toISOString() };
  }
}
