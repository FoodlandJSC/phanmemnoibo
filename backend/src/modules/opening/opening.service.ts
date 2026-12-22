import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { openingMainQuantity, partnerOpeningBalance, type AccountObjectKind, type BankOpeningRow, type OpeningCheck, type OpeningOverview, type OpeningStockLine, type PartnerOpening, type PartnerOpeningRow } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict } from '@/common/errors';
import type { Db } from '@/db/client';
import { openingDateOf } from '@/common/period';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { toMain, unitCostOf, unitInfo } from '../inventory/stock';
import { firstBy } from '@/common/group';

type Trx = Transaction<DB>;
type Conn = Db | Trx;

const amount = z.number().min(0, 'Dư Nợ, Dư Có không được âm.').max(1e15).default(0);
const str = (max = 255) => z.string().trim().max(max).default('');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const idOpt = z.string().nullable().default(null);

const detailSchema = z.object({ id: z.string().default(''), employeeId: idOpt, departmentCode: str(50), purchaseOrder: str(50), salesOrder: str(50), purchaseContract: str(50), salesContract: str(50), loanNo: str(50), debit: amount, credit: amount });
const invoiceSchema = z.object({ id: z.string().default(''), date: date.or(z.literal('')).default(''), docNo: str(50), dueDate: date.nullable().default(null), amount: amount, outstanding: amount, prepaid: amount, employeeId: idOpt });
export const partnerRowSchema = z.object({ id: z.string().default(''), partnerId: z.string().regex(/^\d+$/), debit: amount, credit: amount, details: z.array(detailSchema).default([]), invoices: z.array(invoiceSchema).default([]) });
export const amountsSchema = z.object({ debit: amount, credit: amount });
export const bankRowSchema = z.object({ id: z.string().default(''), bankAccountId: z.string().regex(/^\d+$/), accountNo: z.string().trim().min(1).max(20), debit: amount, credit: amount });
export const stockLineSchema = z.object({
  id: z.string().default(''),
  receiptDate: date,
  receiptNo: str(50),
  itemId: z.string().regex(/^\d+$/, 'chưa chọn mã hàng.'),
  warehouseCode: z.string().trim().min(1, 'chưa chọn kho.'),
  unit: z.string().trim().min(1).max(50),
  quantity: z.number().min(-1e12).max(1e12),
  value: z.number().min(-1e15).max(1e15),
  vatAmount: z.number().min(-1e15).max(1e15).default(0),
  lotNo: str(100),
  expiryDate: date.nullable().default(null),
});
export type PartnerRowInput = z.infer<typeof partnerRowSchema>;
export type BankRowInput = z.infer<typeof bankRowSchema>;
export type StockLineInput = z.infer<typeof stockLineSchema>;

const KIND_DB = { customer: 'CUSTOMER', vendor: 'VENDOR', employee: 'EMPLOYEE' } as const;
const KIND_FE = { CUSTOMER: 'customer', VENDOR: 'vendor', EMPLOYEE: 'employee' } as const;
const ROLE_FLAG = { customer: 'isCustomer', vendor: 'isVendor', employee: 'isEmployee' } as const;
const hasAmount = (r: { debit: number; credit: number }) => r.debit !== 0 || r.credit !== 0;
const uid = () => Math.random().toString(36).slice(2, 10);

/** Số dư ban đầu: tài khoản, ngân hàng, công nợ theo đối tượng (opening_balance) và tồn kho đầu kỳ (phiếu nhập loại 0). */
@Injectable()
export class OpeningService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async partnerRows(db: Conn, where: { kind?: AccountObjectKind; accountNo?: string } = {}): Promise<PartnerOpeningRow[]> {
    let q = db.selectFrom('openingBalance as o').innerJoin('accountObject as a', 'a.accountObjectId', 'o.accountObjectId').select(['o.openingId', 'o.kind', 'o.accountNo', 'o.accountObjectId', 'o.debit', 'o.credit', 'o.details', 'o.invoices', 'a.objectCode', 'a.objectName'])
      .where('o.kind', 'in', where.kind ? [KIND_DB[where.kind]] : ['CUSTOMER', 'VENDOR', 'EMPLOYEE']);
    if (where.accountNo) q = q.where('o.accountNo', '=', where.accountNo);
    const rows = await q.orderBy('o.accountNo').orderBy('a.objectCode').execute();
    return rows.map((r) => ({
      id: r.openingId, kind: KIND_FE[r.kind as keyof typeof KIND_FE], accountNo: r.accountNo, partnerId: r.accountObjectId!, debit: r.debit, credit: r.credit,
      details: (r.details ?? []) as unknown as PartnerOpening['details'], invoices: (r.invoices ?? []) as unknown as PartnerOpening['invoices'], code: r.objectCode, name: r.objectName,
    }));
  }

  private async bankRows(db: Conn): Promise<BankOpeningRow[]> {
    const rows = await db.selectFrom('openingBalance as o').innerJoin('fundAccount as f', 'f.fundId', 'o.fundId').select(['o.openingId', 'o.fundId', 'o.accountNo', 'o.debit', 'o.credit', 'f.bankAccountNumber', 'f.bankName']).where('o.kind', '=', 'BANK').orderBy('f.bankAccountNumber').orderBy('o.accountNo').execute();
    return rows.map((r) => ({ id: r.openingId, bankAccountId: r.fundId!, accountNo: r.accountNo, debit: r.debit, credit: r.credit, bankAccountNo: r.bankAccountNumber ?? '', bankName: r.bankName ?? '' }));
  }

  async overview(): Promise<OpeningOverview> {
    const accounts = await this.db.selectFrom('openingBalance').select(['openingId', 'accountNo', 'debit', 'credit']).where('kind', '=', 'ACCOUNT').orderBy('accountNo').execute();
    return { accounts: accounts.map((a) => ({ id: a.openingId, accountNo: a.accountNo, debit: a.debit, credit: a.credit })), banks: await this.bankRows(this.db), partners: await this.partnerRows(this.db), openingDate: await openingDateOf(this.db) };
  }

  /** Dòng của hộp nhập số dư ngân hàng: số dư đã có, thêm một dòng trống cho mỗi tài khoản đang theo dõi chưa có. */
  async bankEntries(defaultAccountNo: string): Promise<BankOpeningRow[]> {
    const rows = await this.bankRows(this.db);
    const funds = await this.db.selectFrom('fundAccount').select(['fundId', 'bankAccountNumber', 'bankName']).where('fundType', '=', 'BANK').where('isActive', '=', true).execute();
    const blanks = funds.filter((f) => !rows.some((r) => r.bankAccountId === f.fundId)).map((f): BankOpeningRow => ({ id: `ob-${uid()}`, bankAccountId: f.fundId, accountNo: defaultAccountNo, bankAccountNo: f.bankAccountNumber ?? '', bankName: f.bankName ?? '', debit: 0, credit: 0 }));
    return [...rows, ...blanks].sort((a, b) => a.bankAccountNo.localeCompare(b.bankAccountNo));
  }

  /** Mọi đối tượng đúng vai trò, kèm số dư đã có ở tài khoản đang chọn. */
  async partnerEntries(kind: AccountObjectKind, accountNo: string): Promise<PartnerOpeningRow[]> {
    const current = await this.partnerRows(this.db, { kind, accountNo });
    const flag = ROLE_FLAG[kind];
    const objects = await this.db.selectFrom('accountObject').select(['accountObjectId', 'objectCode', 'objectName', 'isActive']).where(flag, '=', true).orderBy('objectCode').execute();
    const currentOf = firstBy(current, (c) => c.partnerId);
    const out = objects.filter((o) => o.isActive || currentOf.has(o.accountObjectId)).map((o): PartnerOpeningRow => {
      const own = currentOf.get(o.accountObjectId);
      return { id: own?.id ?? `op-${uid()}`, kind, accountNo, partnerId: o.accountObjectId, code: o.objectCode, name: o.objectName, debit: own?.debit ?? 0, credit: own?.credit ?? 0, details: own?.details ?? [], invoices: own?.invoices ?? [] };
    });
    const known = new Set(out.map((r) => r.partnerId));
    for (const c of current) if (!known.has(c.partnerId)) out.push(c);
    return out.sort((a, b) => a.code.localeCompare(b.code));
  }

  private async assertAccount(trx: Conn, accountNo: string) {
    if (!(await trx.selectFrom('account').select('accountNo').where('accountNo', '=', accountNo).executeTakeFirst())) throw badRequest(`Tài khoản ${accountNo} không có trong hệ thống tài khoản.`);
  }

  async saveAccount(accountNo: string, amounts: { debit: number; credit: number }, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      await this.assertAccount(trx, accountNo);
      await trx.deleteFrom('openingBalance').where('kind', '=', 'ACCOUNT').where('accountNo', '=', accountNo).execute();
      if (hasAmount(amounts)) await trx.insertInto('openingBalance').values({ kind: 'ACCOUNT', accountNo, debit: amounts.debit, credit: amounts.credit }).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Số dư ban đầu', action: 'edit', reference: `Tài khoản: ${accountNo}`, detail: `Dư Nợ ${amounts.debit}, dư Có ${amounts.credit}` }, trx);
    });
  }

  async saveBanks(rows: BankRowInput[], actor: Actor) {
    const kept = rows.filter(hasAmount);
    if (new Set(kept.map((r) => `${r.bankAccountId}|${r.accountNo}`)).size !== kept.length) throw badRequest('Một tài khoản ngân hàng chỉ có một dòng cho mỗi số tài khoản.');
    await this.db.transaction().execute(async (trx) => {
      for (const r of kept) await this.assertAccount(trx, r.accountNo);
      await trx.deleteFrom('openingBalance').where('kind', '=', 'BANK').execute();
      if (kept.length) await trx.insertInto('openingBalance').values(kept.map((r) => ({ kind: 'BANK', accountNo: r.accountNo, fundId: r.bankAccountId, debit: r.debit, credit: r.credit }))).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Số dư ban đầu', action: 'edit', reference: 'Tài khoản ngân hàng' }, trx);
    });
  }

  /** Số đã thu, trả trừ vào số dư đầu kỳ này. */
  private async settledOf(trx: Conn, docId: string) {
    const r = await sql<{ n: string }>`SELECT COALESCE(SUM(amount + discount_amount), 0)::text AS n FROM cash_voucher_line WHERE extra->>'openingDocId' = ${docId}`.execute(trx.withoutPlugins());
    return Number(r.rows[0]?.n ?? 0);
  }

  private docsOf(row: Pick<PartnerOpening, 'id' | 'kind' | 'debit' | 'credit' | 'invoices'>) {
    const vendor = row.kind === 'vendor';
    const out = row.invoices.map((v) => ({ id: v.id, label: v.docNo, owed: v.outstanding }));
    const net = vendor ? row.credit - row.debit : row.debit - row.credit;
    const left = net - row.invoices.reduce((s, v) => s + v.outstanding - v.prepaid, 0);
    if (row.invoices.length === 0) out.push({ id: row.id, label: 'OPN', owed: vendor ? row.credit : row.debit });
    else if (left !== 0) out.push({ id: row.id, label: 'OPN', owed: Math.max(left, 0) });
    return out;
  }

  /** Khoản đã thu, trả không được lớn hơn số còn phải thu, trả của khoản đó sau khi sửa. */
  private async assertSettled(trx: Conn, before: PartnerOpeningRow[], after: Pick<PartnerOpening, 'id' | 'kind' | 'debit' | 'credit' | 'invoices'>[]) {
    const owedAfter = new Map(after.flatMap((a) => this.docsOf(a)).map((d) => [d.id, d.owed]));
    for (const old of before) {
      if (old.kind === 'employee') continue;
      for (const doc of this.docsOf(old)) {
        const settled = await this.settledOf(trx, doc.id);
        if (settled > 0 && (owedAfter.get(doc.id) ?? 0) < settled) throw badRequest(`Khoản ${doc.label} đã được ${old.kind === 'vendor' ? 'trả' : 'thu'} ${settled.toLocaleString('vi-VN')}, không được xóa hoặc sửa nhỏ hơn số đó.`);
      }
    }
  }

  private async upsertPartner(trx: Trx, kind: AccountObjectKind, accountNo: string, r: { partnerId: string; debit: number; credit: number; details: unknown[]; invoices: unknown[] }) {
    const exist = await trx.selectFrom('openingBalance').select('openingId').where('kind', '=', KIND_DB[kind]).where('accountNo', '=', accountNo).where('accountObjectId', '=', r.partnerId).executeTakeFirst();
    const keep = hasAmount(r) || r.details.length > 0 || r.invoices.length > 0;
    if (!keep) {
      if (exist) await trx.deleteFrom('openingBalance').where('openingId', '=', exist.openingId).execute();
      return null;
    }
    const values = { debit: r.debit, credit: r.credit, details: JSON.stringify(r.details), invoices: JSON.stringify(r.invoices) };
    if (exist) {
      await trx.updateTable('openingBalance').set(values).where('openingId', '=', exist.openingId).execute();
      return exist.openingId;
    }
    return (await trx.insertInto('openingBalance').values({ kind: KIND_DB[kind], accountNo, accountObjectId: r.partnerId, ...values }).returning('openingId').executeTakeFirstOrThrow()).openingId;
  }

  async savePartners(kind: AccountObjectKind, accountNo: string, rows: PartnerRowInput[], actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      await this.assertAccount(trx, accountNo);
      const before = await this.partnerRows(trx, { kind, accountNo });
      const incoming = new Map(rows.map((r) => [r.partnerId, r]));
      const after = before.map((b) => (incoming.has(b.partnerId) ? { ...b, ...incoming.get(b.partnerId)! } : { ...b, debit: 0, credit: 0, details: [], invoices: [] }));
      // Chỉ kiểm các khoản đã có; hàng mới chưa có phiếu thu, chi nào.
      const kept = rows.filter((r) => hasAmount(r) || r.details.length || r.invoices.length);
      const next = before.map((b) => {
        const r = kept.find((k) => k.partnerId === b.partnerId);
        return r ? { id: b.id, kind, debit: r.debit, credit: r.credit, invoices: r.invoices as unknown as PartnerOpening['invoices'] } : { id: b.id, kind, debit: 0, credit: 0, invoices: [] };
      });
      await this.assertSettled(trx, before, next);
      void after;
      for (const r of rows) await this.upsertPartner(trx, kind, accountNo, r);
      await this.audit.record(auditActorOf(actor), { object: 'Số dư ban đầu', action: 'edit', reference: `Công nợ ${kind}: ${accountNo}` }, trx);
    });
  }

  /** Cất chi tiết công nợ của một đối tượng; số dư của đối tượng tính lại theo chi tiết. */
  async savePartnerDetail(kind: AccountObjectKind, accountNo: string, row: PartnerRowInput, actor: Actor): Promise<PartnerOpeningRow> {
    return this.db.transaction().execute(async (trx) => {
      await this.assertAccount(trx, accountNo);
      const details = row.details.filter((d) => hasAmount(d) || d.employeeId || d.departmentCode || d.purchaseOrder || d.salesOrder || d.purchaseContract || d.salesContract || d.loanNo).map((d) => ({ ...d, id: d.id || `d-${uid()}` }));
      const invoices = row.invoices.filter((v) => v.docNo.trim() || v.amount || v.outstanding || v.prepaid).map((v) => ({ ...v, id: v.id || `i-${uid()}`, docNo: v.docNo.trim() }));
      invoices.forEach((v, i) => { if (!v.docNo) throw badRequest(`Dòng hóa đơn ${i + 1}: chưa nhập số hóa đơn/chứng từ.`); });
      const old = (await this.partnerRows(trx, { kind, accountNo })).find((p) => p.partnerId === row.partnerId);
      const hadDetail = !!old && (old.details.length > 0 || old.invoices.length > 0);
      const balance = partnerOpeningBalance(kind, details as unknown as PartnerOpening['details'], invoices as unknown as PartnerOpening['invoices']) ?? (hadDetail ? { debit: 0, credit: 0 } : { debit: row.debit, credit: row.credit });
      if (old) await this.assertSettled(trx, [old], [{ id: old.id, kind, ...balance, invoices: invoices as unknown as PartnerOpening['invoices'] }]);
      await this.upsertPartner(trx, kind, accountNo, { partnerId: row.partnerId, ...balance, details, invoices });
      await this.audit.record(auditActorOf(actor), { object: 'Số dư ban đầu', action: 'edit', reference: `Chi tiết công nợ ${kind}: ${accountNo}` }, trx);
      return (await this.partnerRows(trx, { kind, accountNo })).find((p) => p.partnerId === row.partnerId) ?? { id: row.id, kind, accountNo, partnerId: row.partnerId, code: '', name: '', ...balance, details: [], invoices: [] };
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const row = /^\d+$/.test(id) ? await trx.selectFrom('openingBalance').selectAll().where('openingId', '=', id).executeTakeFirst() : undefined;
      if (!row) return;
      if (row.kind === 'CUSTOMER' || row.kind === 'VENDOR') {
        const [p] = (await this.partnerRows(trx, { kind: KIND_FE[row.kind], accountNo: row.accountNo })).filter((x) => x.id === id);
        if (p) await this.assertSettled(trx, [p], []);
      }
      await trx.deleteFrom('openingBalance').where('openingId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Số dư ban đầu', action: 'delete', reference: `Tài khoản: ${row.accountNo}` }, trx);
    });
  }

  /** Kiểm tra công nợ theo hóa đơn và tồn kho VTHH (cách hiểu `[GIẢ ĐỊNH]` như bản FE cũ). */
  async check(): Promise<OpeningCheck> {
    const partners = (await this.partnerRows(this.db)).filter((p) => p.kind !== 'employee');
    const debts = partners.flatMap((p) => {
      const balance = p.kind === 'vendor' ? p.credit - p.debit : p.debit - p.credit;
      const invoiceTotal = p.invoices.reduce((s, v) => s + v.outstanding - v.prepaid, 0);
      const reason = p.invoices.length === 0 ? (balance !== 0 ? 'Chưa nhập chi tiết theo hóa đơn' : '') : invoiceTotal !== balance ? 'Tổng hóa đơn khác số dư' : '';
      return reason ? [{ kind: p.kind, accountNo: p.accountNo, code: p.code, name: p.name, balance, invoiceTotal, reason }] : [];
    }).sort((a, b) => a.accountNo.localeCompare(b.accountNo) || a.code.localeCompare(b.code));
    const stockRows = await sql<{ account_no: string; value: string }>`SELECT COALESCE(srl.debit_account, '1561') AS account_no, SUM(srl.amount - srl.vat_amount)::text AS value FROM stock_receipt_line srl JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id WHERE sr.receipt_type = 0 GROUP BY 1`.execute(this.db.withoutPlugins());
    const ledgerRows = await this.db.selectFrom('openingBalance').select(['accountNo', 'debit', 'credit']).where('kind', '=', 'ACCOUNT').where('accountNo', 'like', '15%').execute();
    const stockBy = new Map(stockRows.rows.map((r) => [r.account_no, Number(r.value)]));
    const ledgerBy = new Map<string, number>();
    for (const a of ledgerRows) ledgerBy.set(a.accountNo, (ledgerBy.get(a.accountNo) ?? 0) + a.debit - a.credit);
    const stock = [...new Set([...stockBy.keys(), ...ledgerBy.keys()])].sort().map((accountNo) => ({ accountNo, ledger: ledgerBy.get(accountNo) ?? 0, stock: Math.round(stockBy.get(accountNo) ?? 0) })).filter((r) => r.ledger !== r.stock);
    return { debts, stock };
  }

  async stockLines(db: Conn = this.db): Promise<OpeningStockLine[]> {
    const rows = await sql<Record<string, string | null>>`
      SELECT srl.line_id::text AS id, sr.posting_date::text AS receipt_date, sr.doc_no, srl.item_id::text, i.item_code, i.item_name, w.warehouse_code, srl.unit, srl.quantity::text, (srl.amount - srl.vat_amount)::text AS value, srl.vat_amount::text AS vat,
             srl.lot_no, srl.expiry_date::text, srl.conversion_rate::text AS rate, srl.conversion_operator AS operator, sr.extra->>'performerId' AS performer_id
      FROM stock_receipt_line srl JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id JOIN item i ON i.item_id = srl.item_id JOIN warehouse w ON w.warehouse_id = srl.warehouse_id
      WHERE sr.receipt_type = 0 ORDER BY sr.posting_date, i.item_code, srl.line_id`.execute(db.withoutPlugins());
    return rows.rows.map((r) => {
      const quantity = Number(r.quantity);
      const value = Number(r.value);
      const vatAmount = Number(r.vat);
      const vatRate = value ? Math.round((vatAmount / value) * 1000) / 10 : 0;
      return { vatRate, vatAmount, id: r.id!, receiptDate: r.receipt_date!, receiptNo: r.doc_no!, itemId: r.item_id!, itemCode: r.item_code!, itemName: r.item_name!, warehouseCode: r.warehouse_code!, unit: r.unit!, quantity, unitPrice: quantity ? Number(r.value) / quantity : 0, value: Number(r.value), lotNo: r.lot_no ?? '', expiryDate: r.expiry_date ?? null, rate: Number(r.rate), operator: r.operator as '*' | '/', performerId: r.performer_id ?? null };
    });
  }

  /** Lưu toàn bộ tồn đầu kỳ; lô đã xuất thì không được xóa, đổi hàng, đổi kho hay giảm dưới số đã xuất. */
  async saveStock(lines: StockLineInput[], performerId: string, actor: Actor) {
    await this.db.transaction().execute((trx) => this.saveStockIn(trx, lines, performerId, actor));
  }

  /** Phần ghi của `saveStock`, dùng chung với nhập từ Excel. `lines` là toàn bộ tồn đầu kỳ sau khi sửa. */
  async saveStockIn(trx: Trx, lines: StockLineInput[], performerId: string, actor: Actor) {
    if (!/^\d+$/.test(performerId)) throw badRequest('Chọn người thực hiện.');
    const existing = await sql<{ line_id: string; receipt_id: string; item_id: string; warehouse_id: string; doc_no: string; main_quantity: string }>`
      SELECT srl.line_id::text, sr.stock_receipt_id::text AS receipt_id, srl.item_id::text, srl.warehouse_id::text, sr.doc_no, srl.main_quantity::text FROM stock_receipt_line srl JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id WHERE sr.receipt_type = 0 FOR UPDATE OF srl`.execute(trx.withoutPlugins());
    const have = new Map(existing.rows.map((e) => [e.line_id, e]));
    const whCodes = [...new Set(lines.map((l) => l.warehouseCode))];
    const wh = await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', whCodes.length ? whCodes : ['']).execute();
    const warehouseId = new Map(wh.map((w) => [w.warehouseCode, w.warehouseId]));
    const info = await unitInfo(trx, lines.map((l) => l.itemId));
    const items = await trx.selectFrom('item').select(['itemId', 'itemName', 'inventoryAccount']).where('itemId', 'in', [...new Set(lines.map((l) => l.itemId))].length ? [...new Set(lines.map((l) => l.itemId))] : ['0']).execute();
    const itemBy = new Map(items.map((i) => [i.itemId, i]));
    lines.forEach((l, i) => {
      const at = `Dòng ${i + 1}`;
      if (!warehouseId.has(l.warehouseCode)) throw badRequest(`${at}: kho không còn tồn tại.`);
      if (!itemBy.has(l.itemId)) throw badRequest(`${at}: mặt hàng không còn tồn tại.`);
      if (!l.receiptDate) throw badRequest(`${at}: chưa nhập ngày nhập kho.`);
    });
    const kept = new Set(lines.filter((l) => have.has(l.id)).map((l) => l.id));
    // Lô đã xuất: không xóa, đổi hàng, đổi kho, giảm dưới số đã xuất.
    for (const old of existing.rows) {
      const used = await sql<{ n: string }>`SELECT COALESCE(SUM(quantity), 0)::text AS n FROM stock_issue_allocation WHERE stock_receipt_line_id = ${old.line_id}`.execute(trx.withoutPlugins());
      const issued = Number(used.rows[0]!.n);
      if (issued === 0) continue;
      const line = lines.find((l) => l.id === old.line_id);
      const mainQty = line ? toMain(line.quantity, info(line.itemId, line.unit)) : 0;
      if (!line || line.itemId !== old.item_id || warehouseId.get(line.warehouseCode) !== old.warehouse_id || mainQty < issued) throw conflict(`Lô tồn đầu kỳ đã xuất ${issued}, không được xóa, đổi mã hàng, đổi kho hay giảm dưới số đã xuất.`);
    }
    const gone = existing.rows.filter((e) => !kept.has(e.line_id));
    for (const g of gone) await trx.deleteFrom('stockReceipt').where('stockReceiptId', '=', g.receipt_id).execute();
    const taken = new Set((await trx.selectFrom('stockReceipt').select('docNo').execute()).map((r) => r.docNo.toLocaleLowerCase('vi')));
    for (const l of lines) {
      const u = info(l.itemId, l.unit);
      const mainQty = toMain(l.quantity, u);
      const item = itemBy.get(l.itemId)!;
      // Giá trị lô gồm thuế (giá vốn để phân tích); sổ kho và giá vốn hạch toán lấy phần chưa thuế.
      const amount = l.value + l.vatAmount;
      const common = { itemId: l.itemId, itemName: item.itemName, warehouseId: warehouseId.get(l.warehouseCode)!, debitAccount: item.inventoryAccount || '1561', unit: l.unit, quantity: l.quantity, unitCost: unitCostOf(amount, l.quantity), amount, vatAmount: l.vatAmount, mainUnit: u.mainUnit, conversionRate: u.rate, conversionOperator: u.operator, mainQuantity: mainQty, mainUnitCost: unitCostOf(amount, mainQty), lotNo: l.lotNo || null, expiryDate: l.expiryDate };
      if (kept.has(l.id)) {
        const old = have.get(l.id)!;
        await trx.updateTable('stockReceiptLine').set(common).where('lineId', '=', l.id).execute();
        await trx.updateTable('stockReceipt').set({ postingDate: l.receiptDate, docDate: l.receiptDate, totalQuantity: mainQty, totalAmount: amount }).where('stockReceiptId', '=', old.receipt_id).execute();
        continue;
      }
      const base = l.receiptNo.trim() || 'OPN';
      let docNo = base;
      for (let n = 2; taken.has(docNo.toLocaleLowerCase('vi')); n++) docNo = `${base}-${n}`;
      taken.add(docNo.toLocaleLowerCase('vi'));
      const { stockReceiptId } = await trx.insertInto('stockReceipt').values({ receiptType: 0, docNo, postingDate: l.receiptDate, docDate: l.receiptDate, description: 'Tồn đầu kỳ', extra: JSON.stringify({ performerId }), totalQuantity: mainQty, totalAmount: amount, isPosted: true, postedAt: new Date(), createdBy: actor.user.id }).returning('stockReceiptId').executeTakeFirstOrThrow();
      await trx.insertInto('stockReceiptLine').values({ stockReceiptId, sortOrder: 1, ...common }).execute();
    }
    await this.audit.record(auditActorOf(actor), { object: 'Tồn kho đầu kỳ', action: 'edit', reference: `${lines.length} dòng` }, trx);
  }
}
