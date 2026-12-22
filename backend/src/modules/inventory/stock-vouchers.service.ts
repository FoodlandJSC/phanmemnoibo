import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { STOCK_ISSUE_NAME, STOCK_RECEIPT_NAME, splitReferences, type StockIssueLine, type StockReceiptLine, type StockReceiptType, type StockVoucherRow } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { replaceGl } from './gl';
import { allocateFifo, assertReceiptNotUsed, averageVatShare, insertReceipt, issueVat, toMain, totalVat, unitInfo, vatIn } from './stock';
import { anyId, firstBy, groupBy } from '@/common/group';

type Trx = Transaction<DB>;
type Conn = Db | Trx;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const str = (max = 255) => z.string().trim().max(max).default('');
const id = z.string().regex(/^\d+$/);
const money = z.number().min(0).max(1e15).default(0);

const RECEIPT_TYPE = { production: 2, salesReturn: 3, other: 5 } as const;
const TYPE_OF_RECEIPT: Record<number, StockReceiptType> = { 2: 'production', 3: 'salesReturn', 5: 'other' };

const receiptLine = z.object({
  id: z.string().default(''),
  itemId: z.string().default(''),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: str(500),
  warehouseCode: z.string().trim().min(1, 'Mọi dòng hàng phải chọn kho.'),
  debitAccount: z.string().trim().min(1, 'Chọn TK Nợ cho từng dòng.'),
  creditAccount: str(20),
  specCode: str(100),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.'),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.'),
  unitPrice: money,
  amount: money,
  lotNo: str(100),
  expiryDate: isoDate.nullable().default(null),
  productionOrderNo: str(50),
  finishedProduct: str(100),
  issueNo: str(50),
  loanNo: str(50),
  expenseItem: str(50),
  department: str(50),
  costObject: str(50),
  project: str(50),
  salesOrder: str(50),
  salesContract: str(50),
  statCode: str(50),
});

export const stockReceiptSchema = z.object({
  type: z.enum(['production', 'salesReturn', 'other']),
  receiptNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  postingDate: isoDate,
  voucherDate: isoDate,
  objectId: id.nullable().default(null),
  objectName: str(),
  deliverer: str(),
  description: str(500),
  salesPersonId: id.nullable().default(null),
  attached: str(100),
  referenceNote: str(500),
  productionOrderNo: str(50),
  salesReturnNo: str(50),
  priceMode: z.enum(['fromIssue', 'manual']).default('manual'),
  lines: z.array(receiptLine).min(1, 'Phiếu cần có ít nhất một dòng hàng.'),
});
export type StockReceiptInput = z.infer<typeof stockReceiptSchema>;

const issueLine = z.object({
  id: z.string().default(''),
  itemId: z.string().default(''),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: str(500),
  warehouseCode: z.string().trim().min(1, 'Mọi dòng hàng phải chọn kho.'),
  debitAccount: z.string().trim().min(1, 'Chọn TK Nợ cho từng dòng.'),
  creditAccount: z.string().trim().min(1, 'Chọn TK Có cho từng dòng.'),
  specCode: str(100),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.'),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.'),
  unitPrice: money,
  amount: money,
  lotId: id.nullable().default(null),
  receiptNo: str(50),
  lotNo: str(100),
  expiryDate: isoDate.nullable().default(null),
  offsetNo: str(50),
  loanNo: str(50),
  objectCode: str(50),
  objectName: str(255),
  expenseItem: str(50),
  department: str(50),
  statCode: str(50),
});

export const stockIssueSchema = z.object({
  issueNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  postingDate: isoDate,
  voucherDate: isoDate,
  objectId: id.nullable().default(null),
  objectName: str(),
  receiver: str(),
  address: str(500),
  reason: str(500),
  attached: str(100),
  referenceNote: str(500),
  deliveryPlace: str(500),
  lines: z.array(issueLine).min(1, 'Phiếu cần có ít nhất một dòng hàng.'),
});
export type StockIssueInput = z.infer<typeof stockIssueSchema>;

const round4 = (n: number) => Math.round(n * 10000) / 10000;

@Injectable()
export class StockVouchersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /* ---------- Danh sách Nhập/xuất kho (mọi nguồn) ---------- */

  /** `owner`: ẩn phiếu kho sinh từ chứng từ bán, hàng trả lại của người khác (tổ bán). */
  async list(params: { from: string; to: string }, owner: string | null = null): Promise<StockVoucherRow[]> {
    const receipts = await sql<{ id: string; kind: number; ref: string | null; sales_ref: string | null; posting_date: string; doc_date: string; doc_no: string; description: string | null; total: string; person: string | null; object_name: string | null }>`
      SELECT sr.stock_receipt_id::text AS id, sr.receipt_type AS kind, sr.purchase_voucher_id::text AS ref, sr.sales_return_id::text AS sales_ref,
             sr.posting_date, sr.doc_date, sr.doc_no, sr.description, sr.total_amount::text AS total, sr.deliverer_name AS person, sr.object_name
      FROM stock_receipt sr WHERE sr.receipt_type IN (1, 2, 3, 5) AND sr.posting_date BETWEEN ${params.from} AND ${params.to}
        ${owner ? sql`AND (sr.sales_return_id IS NULL OR EXISTS (SELECT 1 FROM sales_return s WHERE s.sales_return_id = sr.sales_return_id AND s.created_by = ${owner}))` : sql``}`.execute(this.db.withoutPlugins());
    const issues = await sql<{ id: string; kind: number; sales_ref: string | null; purchase_return_ref: string | null; posting_date: string; doc_date: string; doc_no: string; description: string | null; total: string; person: string | null; object_name: string | null }>`
      SELECT si.stock_issue_id::text AS id, si.issue_type AS kind, si.sales_voucher_id::text AS sales_ref, si.purchase_return_id::text AS purchase_return_ref,
             si.posting_date, si.doc_date, si.doc_no, si.description, si.total_amount::text AS total, si.receiver_name AS person, si.object_name
      FROM stock_issue si WHERE si.issue_type IN (1, 2, 4, 5) AND si.posting_date BETWEEN ${params.from} AND ${params.to}
        ${owner ? sql`AND (si.sales_voucher_id IS NULL OR EXISTS (SELECT 1 FROM sales_voucher s WHERE s.sales_voucher_id = si.sales_voucher_id AND s.created_by = ${owner}))` : sql``}`.execute(this.db.withoutPlugins());
    const rLines = receipts.rows.length
      ? await sql<{ doc: string; id: string; item_code: string; item_name: string; warehouse: string; unit: string; qty: string; cost: string; amount: string; lot: string | null; expiry: string | null }>`
          SELECT l.stock_receipt_id::text AS doc, l.line_id::text AS id, i.item_code, l.item_name, w.warehouse_code AS warehouse, l.unit, l.quantity::text AS qty, l.unit_cost::text AS cost, l.amount::text AS amount, l.lot_no AS lot, l.expiry_date AS expiry
          FROM stock_receipt_line l JOIN item i ON i.item_id = l.item_id JOIN warehouse w ON w.warehouse_id = l.warehouse_id
          WHERE l.stock_receipt_id = ANY(${receipts.rows.map((r) => r.id)}::bigint[]) ORDER BY l.sort_order`.execute(this.db.withoutPlugins())
      : { rows: [] };
    const iLines = issues.rows.length
      ? await sql<{ doc: string; id: string; item_code: string; item_name: string; warehouse: string; unit: string; qty: string; cost: string; amount: string; lot: string | null; expiry: string | null }>`
          SELECT l.stock_issue_id::text AS doc, l.line_id::text AS id, i.item_code, l.item_name, w.warehouse_code AS warehouse, l.unit, l.quantity::text AS qty, l.unit_cost::text AS cost, l.cost_amount::text AS amount,
                 (SELECT string_agg(DISTINCT r.lot_no, ', ') FROM stock_issue_allocation a JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id WHERE a.stock_issue_line_id = l.line_id) AS lot,
                 (SELECT MIN(r.expiry_date) FROM stock_issue_allocation a JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id WHERE a.stock_issue_line_id = l.line_id) AS expiry
          FROM stock_issue_line l JOIN item i ON i.item_id = l.item_id JOIN warehouse w ON w.warehouse_id = l.warehouse_id
          WHERE l.stock_issue_id = ANY(${issues.rows.map((r) => r.id)}::bigint[]) ORDER BY l.sort_order`.execute(this.db.withoutPlugins())
      : { rows: [] };
    const toLines = (rows: typeof rLines.rows, doc: string): StockVoucherRow['lines'] =>
      rows.filter((r) => r.doc === doc).map((r) => ({ id: r.id, itemCode: r.item_code, itemName: r.item_name, warehouseCode: r.warehouse, unit: r.unit, quantity: Number(r.qty), unitPrice: Number(r.cost), amount: Number(r.amount), lotNo: r.lot ?? '', expiryDate: r.expiry }));
    const rows: StockVoucherRow[] = [
      ...receipts.rows.map((r): StockVoucherRow => {
        const source = r.kind === 1 ? 'purchase' : r.kind === 3 && r.sales_ref ? 'salesReturn' : 'receipt';
        const typeName = r.kind === 1 ? 'Nhập kho mua hàng' : r.kind === 3 && r.sales_ref ? 'Nhập kho từ hàng bán bị trả lại' : STOCK_RECEIPT_NAME[TYPE_OF_RECEIPT[r.kind] ?? 'other'];
        return { id: source === 'purchase' ? r.ref! : source === 'salesReturn' ? r.sales_ref! : r.id, source, postingDate: r.posting_date, voucherDate: r.doc_date, voucherNo: r.doc_no, description: r.description ?? '', totalAmount: Number(r.total), person: r.person ?? '', objectName: r.kind === 2 ? '' : (r.object_name ?? ''), typeName, lines: toLines(rLines.rows, r.id) };
      }),
      ...issues.rows.map((r): StockVoucherRow => {
        const source = r.kind === 1 ? 'sales' : r.kind === 5 ? 'purchaseReturn' : 'issue';
        const typeName = r.kind === 1 ? 'Xuất kho bán hàng' : r.kind === 5 ? 'Xuất kho trả lại hàng mua' : STOCK_ISSUE_NAME;
        return { id: source === 'sales' ? r.sales_ref! : source === 'purchaseReturn' ? (r.purchase_return_ref ?? r.id) : r.id, source, postingDate: r.posting_date, voucherDate: r.doc_date, voucherNo: r.doc_no, description: r.description ?? '', totalAmount: Number(r.total), person: r.person ?? '', objectName: r.object_name ?? '', typeName, lines: toLines(iLines.rows, r.id) };
      }),
    ];
    return rows.sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo));
  }

  async nextReceiptNo() {
    return nextNumber(this.db, 'NK', 6, 21000, [
      { table: 'purchase_voucher', column: 'voucher_no' },
      { table: 'stock_receipt', column: 'doc_no' },
    ]);
  }

  async nextIssueNo() {
    return nextNumber(this.db, 'XK', 6, 65500, [{ table: 'stock_issue', column: 'doc_no' }]);
  }

  /** Dòng xuất bán có thể trả lại: lấy giá vốn và hạn dùng của lô gốc. */
  async returnableIssues() {
    const rows = await sql<{ doc_no: string; item_code: string; customer: string | null; warehouse: string; cost: string; expiry: string | null }>`
      SELECT si.doc_no, i.item_code, si.account_object_id::text AS customer, w.warehouse_code AS warehouse, a.unit_cost::text AS cost, r.expiry_date AS expiry
      FROM stock_issue_allocation a JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id AND si.issue_type = 1
      JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id JOIN item i ON i.item_id = il.item_id JOIN warehouse w ON w.warehouse_id = il.warehouse_id`.execute(this.db.withoutPlugins());
    return rows.rows.map((r) => ({ docNo: r.doc_no, itemCode: r.item_code, customerId: r.customer ?? '', warehouseCode: r.warehouse, unitCost: Number(r.cost), expiryDate: r.expiry }));
  }

  /* ---------- Phiếu nhập lập ở Kho ---------- */

  private async loadReceipts(db: Conn, ids: string[]) {
    if (ids.length === 0) return [];
    const heads = await db
      .selectFrom('stockReceipt as r')
      .leftJoin('accountObject as o', 'o.accountObjectId', 'r.accountObjectId')
      .selectAll('r')
      .select('o.objectCode as objectCode')
      .where('r.stockReceiptId', 'in', ids)
      .where('r.receiptType', 'in', [2, 3, 5])
      .execute();
    if (heads.length === 0) return [];
    const lines = await db
      .selectFrom('stockReceiptLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .innerJoin('warehouse as w', 'w.warehouseId', 'l.warehouseId')
      .selectAll('l')
      .select(['i.itemCode', 'w.warehouseCode'])
      .where('l.stockReceiptId', '=', anyId(heads.map((h) => h.stockReceiptId)))
      .orderBy('l.sortOrder')
      .execute();
    const linesOf = groupBy(lines, (l) => l.stockReceiptId);
    return heads.map((h) => {
      const e = (h.extra ?? {}) as Record<string, string>;
      return {
        id: h.stockReceiptId,
        type: TYPE_OF_RECEIPT[h.receiptType]!,
        receiptNo: h.docNo,
        postingDate: h.postingDate,
        voucherDate: h.docDate,
        objectId: h.accountObjectId,
        objectCode: h.objectCode ?? '',
        objectName: h.objectName ?? '',
        deliverer: h.delivererName ?? '',
        description: h.description ?? '',
        salesPersonId: e.salesPersonId ?? null,
        attached: e.attached ?? '',
        referenceNote: h.referenceNote ?? '',
        productionOrderNo: h.productionOrderNo ?? '',
        salesReturnNo: e.salesReturnNo ?? '',
        priceMode: (e.priceMode as 'fromIssue' | 'manual') ?? 'manual',
        lines: (linesOf.get(h.stockReceiptId) ?? [])
          .map((l): StockReceiptLine => {
            const x = (l.extra ?? {}) as Record<string, string>;
            return {
              id: l.lineId, itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, warehouseCode: l.warehouseCode, debitAccount: l.debitAccount, creditAccount: l.creditAccount ?? '',
              specCode: l.specCode ?? '', unit: l.unit, quantity: l.quantity, unitPrice: l.unitCost, amount: l.amount, lotNo: l.lotNo ?? '', expiryDate: l.expiryDate,
              productionOrderNo: l.productionOrderNo ?? '', finishedProduct: x.finishedProduct ?? '', issueNo: x.issueNo ?? '', loanNo: x.loanNo ?? '',
              expenseItem: l.expenseItem ?? '', department: l.department ?? '', costObject: l.costObject ?? '', project: l.project ?? '', salesOrder: x.salesOrder ?? '', salesContract: x.salesContract ?? '', statCode: l.statCode ?? '',
            };
          }),
      };
    });
  }

  async getReceipt(idValue: string) {
    const [r] = /^\d+$/.test(idValue) ? await this.loadReceipts(this.db, [idValue]) : [];
    if (!r) throw notFound('Không tìm thấy phiếu nhập kho.');
    return r;
  }

  async findByReference(referenceNote: string) {
    const rows = await this.db.selectFrom('stockReceipt').select('stockReceiptId').where('receiptType', 'in', [2, 3, 5]).where('referenceNote', 'is not', null).execute();
    const candidates = await this.db.selectFrom('stockReceipt').select(['stockReceiptId', 'referenceNote']).where('stockReceiptId', 'in', rows.map((r) => r.stockReceiptId).length ? rows.map((r) => r.stockReceiptId) : ['0']).execute();
    const hit = candidates.find((c) => splitReferences(c.referenceNote ?? '').includes(referenceNote));
    return hit ? (await this.loadReceipts(this.db, [hit.stockReceiptId]))[0] ?? null : null;
  }

  private async resolveLines(trx: Trx, lines: { itemCode: string; warehouseCode: string }[]) {
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode']).where('itemCode', 'in', [...new Set(lines.map((l) => l.itemCode))]).execute();
    const itemId = new Map(items.map((i) => [i.itemCode, i.itemId]));
    const missing = [...new Set(lines.map((l) => l.itemCode).filter((c) => !itemId.has(c)))];
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const codes = [...new Set(lines.map((l) => l.warehouseCode))];
    const wh = await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', codes).execute();
    const warehouseId = new Map(wh.map((w) => [w.warehouseCode, w.warehouseId]));
    const bad = codes.filter((c) => !warehouseId.has(c));
    if (bad.length) throw badRequest(`Kho không còn tồn tại: ${bad.join(', ')}.`);
    return { itemId, warehouseId };
  }

  private async assertAccounts(trx: Trx, accounts: string[]) {
    const list = [...new Set(accounts.filter(Boolean))];
    if (!list.length) return;
    const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', list).execute()).map((a) => a.accountNo));
    const unknown = list.filter((a) => !found.has(a));
    if (unknown.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${unknown.join(', ')}.`);
  }

  private async writeReceipt(trx: Trx, input: StockReceiptInput, actor: Actor, receiptId: string | null) {
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.description.trim()) throw badRequest('Nhập diễn giải.');
    if (input.type !== 'production' && !input.deliverer.trim()) throw badRequest('Nhập người giao hàng.');
    if (input.type === 'salesReturn' && !input.salesPersonId) throw badRequest('Chọn NV bán hàng.');
    if (input.type === 'salesReturn' && !input.salesReturnNo.trim()) throw badRequest('Nhập số chứng từ hàng bán bị trả lại.');
    if (input.type === 'production' && !input.productionOrderNo.trim()) throw badRequest('Nhập số lệnh sản xuất.');
    const no = input.receiptNo.toLocaleLowerCase('vi');
    const dup =
      (await trx.selectFrom('stockReceipt').select('stockReceiptId').where(sql<boolean>`lower(doc_no) = ${no}`).$if(!!receiptId, (q) => q.where('stockReceiptId', '<>', receiptId!)).executeTakeFirst()) ??
      (await trx.selectFrom('purchaseVoucher').select('purchaseVoucherId').where(sql<boolean>`lower(voucher_no) = ${no}`).executeTakeFirst());
    if (dup) throw conflict(`Số chứng từ "${input.receiptNo}" đã tồn tại.`);
    const { itemId, warehouseId } = await this.resolveLines(trx, input.lines);
    await this.assertAccounts(trx, input.lines.flatMap((l) => [l.debitAccount, l.creditAccount]));
    if (receiptId) {
      await assertReceiptNotUsed(trx, { stockReceiptId: receiptId }, 'Hàng nhập theo phiếu này đã được xuất, không sửa hoặc xóa được.');
      await trx.deleteFrom('stockReceipt').where('stockReceiptId', '=', receiptId).execute();
      await trx.deleteFrom('generalLedger').where('refType', '=', 'STOCK_RECEIPT').where('refId', '=', receiptId).execute();
    }
    const lines: ((typeof input.lines)[number] & { amount: number; vatAmount: number })[] = [];
    for (const l of input.lines) {
      const amount = Math.round(l.quantity * l.unitPrice);
      let vatAmount = 0;
      // Hàng bán bị trả lại nhập ở Kho: giá lấy từ giá xuất (gồm thuế) nên phải tách phần thuế.
      // Phiếu nhập khác (sản xuất, kiểm kê thừa...) ghi sổ đúng giá người dùng nhập.
      if (input.type === 'salesReturn') {
        const item = await trx.selectFrom('item').select(['itemId', 'vatRate']).where('itemId', '=', itemId.get(l.itemCode)!).executeTakeFirstOrThrow();
        const sold = l.issueNo ? await issueVat(trx, { issueNo: l.issueNo, itemId: item.itemId }) : [];
        const rate = item.vatRate ?? 0;
        vatAmount = vatIn(amount, sold.length ? averageVatShare(sold) : rate / (100 + rate));
      }
      lines.push({ ...l, amount, vatAmount });
    }
    const res = await insertReceipt(
      trx,
      {
        receiptType: RECEIPT_TYPE[input.type],
        docNo: input.receiptNo,
        postingDate: input.postingDate,
        docDate: input.voucherDate,
        accountObjectId: input.objectId,
        objectName: input.objectName,
        delivererName: input.deliverer,
        description: input.description,
        referenceNote: input.referenceNote,
        productionOrderNo: input.type === 'production' ? input.productionOrderNo : null,
        createdBy: actor.user.id,
        stockReceiptId: receiptId,
      },
      lines.map((l) => ({
        itemId: itemId.get(l.itemCode)!, itemName: l.itemName, warehouseId: warehouseId.get(l.warehouseCode)!, debitAccount: l.debitAccount, creditAccount: l.creditAccount || null,
        specCode: l.specCode, unit: l.unit, quantity: l.quantity, amount: l.amount, vatAmount: l.vatAmount, lotNo: l.lotNo, expiryDate: l.expiryDate,
        expenseItem: l.expenseItem, department: l.department, costObject: l.costObject, project: l.project, productionOrderNo: l.productionOrderNo, statCode: l.statCode,
      })),
    );
    await trx.updateTable('stockReceipt').set({ extra: JSON.stringify({ salesPersonId: input.salesPersonId, attached: input.attached, salesReturnNo: input.salesReturnNo, priceMode: input.priceMode }) }).where('stockReceiptId', '=', res.stockReceiptId).execute();
    for (const [index, l] of lines.entries()) {
      await trx.updateTable('stockReceiptLine').set({ extra: JSON.stringify({ finishedProduct: l.finishedProduct, issueNo: l.issueNo, loanNo: l.loanNo, salesOrder: l.salesOrder, salesContract: l.salesContract }) }).where('lineId', '=', res.lineIds[index]!).execute();
    }
    await replaceGl(
      trx,
      { refType: 'STOCK_RECEIPT', refId: res.stockReceiptId, postingDate: input.postingDate, docDate: input.voucherDate, docNo: input.receiptNo, currencyCode: 'VND' },
      lines.map((l, index) => ({ ...l, lineId: res.lineIds[index]! })).filter((l) => l.creditAccount).map((l) => ({ refLineId: l.lineId, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: l.amount - l.vatAmount, amount: l.amount - l.vatAmount, itemId: itemId.get(l.itemCode)!, accountObjectId: input.objectId, description: input.description || l.itemName, expenseItem: l.expenseItem, department: l.department, costObject: l.costObject, project: l.project })),
    );
    return res.stockReceiptId;
  }

  async createReceipt(input: StockReceiptInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const newId = await this.writeReceipt(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: STOCK_RECEIPT_NAME[input.type], action: 'add', reference: `Số: ${input.receiptNo}` }, trx);
      return (await this.loadReceipts(trx, [newId]))[0]!;
    });
  }

  async updateReceipt(idValue: string, input: StockReceiptInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(idValue) ? await this.loadReceipts(trx, [idValue]) : [];
      if (!before) throw notFound('Không tìm thấy phiếu nhập kho.');
      const newId = await this.writeReceipt(trx, input, actor, idValue);
      await this.audit.record(auditActorOf(actor), { object: STOCK_RECEIPT_NAME[input.type], action: 'edit', reference: `Số: ${input.receiptNo}` }, trx);
      return (await this.loadReceipts(trx, [newId]))[0]!;
    });
  }

  async removeReceipt(idValue: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [r] = /^\d+$/.test(idValue) ? await this.loadReceipts(trx, [idValue]) : [];
      if (!r) throw notFound('Không tìm thấy phiếu nhập kho.');
      await assertReceiptNotUsed(trx, { stockReceiptId: idValue }, 'Hàng nhập theo phiếu này đã được xuất, không sửa hoặc xóa được.');
      await trx.deleteFrom('generalLedger').where('refType', '=', 'STOCK_RECEIPT').where('refId', '=', idValue).execute();
      await trx.deleteFrom('stockReceipt').where('stockReceiptId', '=', idValue).execute();
      await this.audit.record(auditActorOf(actor), { object: STOCK_RECEIPT_NAME[r.type], action: 'delete', reference: `Số: ${r.receiptNo}` }, trx);
    });
  }

  /* ---------- Phiếu xuất khác lập ở Kho ---------- */

  private async loadIssues(db: Conn, ids: string[]) {
    if (ids.length === 0) return [];
    const heads = await db
      .selectFrom('stockIssue as s')
      .leftJoin('accountObject as o', 'o.accountObjectId', 's.accountObjectId')
      .selectAll('s')
      .select('o.objectCode as objectCode')
      .where('s.stockIssueId', 'in', ids)
      .where('s.issueType', '=', 4)
      .execute();
    if (heads.length === 0) return [];
    const lines = await db
      .selectFrom('stockIssueLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .innerJoin('warehouse as w', 'w.warehouseId', 'l.warehouseId')
      .selectAll('l')
      .select(['i.itemCode', 'w.warehouseCode'])
      .where('l.stockIssueId', '=', anyId(heads.map((h) => h.stockIssueId)))
      .orderBy('l.sortOrder')
      .execute();
    const allocs = lines.length
      ? await db.selectFrom('stockIssueAllocation as a').innerJoin('stockReceiptLine as r', 'r.lineId', 'a.stockReceiptLineId').innerJoin('stockReceipt as sr', 'sr.stockReceiptId', 'r.stockReceiptId').select(['a.stockIssueLineId', 'a.stockReceiptLineId', 'r.lotNo', 'r.expiryDate', 'sr.docNo as receiptNo']).where('a.stockIssueLineId', '=', anyId(lines.map((l) => l.lineId))).execute()
      : [];
    const linesOf = groupBy(lines, (l) => l.stockIssueId);
    const allocationOf = firstBy(allocs, (y) => y.stockIssueLineId);
    return heads.map((h) => {
      const e = (h.extra ?? {}) as Record<string, string>;
      return {
        id: h.stockIssueId,
        issueNo: h.docNo,
        postingDate: h.postingDate,
        voucherDate: h.docDate,
        objectId: h.accountObjectId,
        objectCode: h.objectCode ?? '',
        objectName: h.objectName ?? '',
        receiver: h.receiverName ?? '',
        address: h.address ?? '',
        reason: h.description ?? '',
        attached: e.attached ?? '',
        referenceNote: h.referenceNote ?? '',
        deliveryPlace: e.deliveryPlace ?? '',
        lines: (linesOf.get(h.stockIssueId) ?? [])
          .map((l): StockIssueLine => {
            const x = (l.extra ?? {}) as Record<string, string>;
            const a = allocationOf.get(l.lineId);
            return {
              id: l.lineId, itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, warehouseCode: l.warehouseCode, debitAccount: l.debitAccount, creditAccount: l.creditAccount, specCode: l.specCode ?? '', unit: l.unit,
              quantity: l.quantity, unitPrice: l.unitCost, amount: l.costAmount, lotId: a?.stockReceiptLineId ?? null, receiptNo: a?.receiptNo ?? '', lotNo: a?.lotNo ?? '', expiryDate: a?.expiryDate ?? null,
              offsetNo: x.offsetNo ?? '', loanNo: x.loanNo ?? '', objectCode: x.objectCode ?? '', objectName: x.objectName ?? '', expenseItem: l.expenseItem ?? '', department: l.department ?? '', statCode: l.statCode ?? '',
            };
          }),
      };
    });
  }

  async getIssue(idValue: string) {
    const [r] = /^\d+$/.test(idValue) ? await this.loadIssues(this.db, [idValue]) : [];
    if (!r) throw notFound('Không tìm thấy phiếu xuất kho.');
    return r;
  }

  private async writeIssue(trx: Trx, input: StockIssueInput, actor: Actor, issueId: string | null) {
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.receiver.trim()) throw badRequest('Nhập người nhận.');
    if (!input.reason.trim()) throw badRequest('Nhập lý do xuất.');
    const dup = await trx.selectFrom('stockIssue').select('stockIssueId').where(sql<boolean>`lower(doc_no) = ${input.issueNo.toLocaleLowerCase('vi')}`).$if(!!issueId, (q) => q.where('stockIssueId', '<>', issueId!)).executeTakeFirst();
    if (dup) throw conflict(`Số chứng từ "${input.issueNo}" đã tồn tại.`);
    const { itemId, warehouseId } = await this.resolveLines(trx, input.lines);
    await this.assertAccounts(trx, input.lines.flatMap((l) => [l.debitAccount, l.creditAccount]));
    if (issueId) {
      await trx.deleteFrom('generalLedger').where('refType', '=', 'STOCK_ISSUE').where('refId', '=', issueId).execute();
      await trx.deleteFrom('stockIssue').where('stockIssueId', '=', issueId).execute();
    }
    const info = await unitInfo(trx, [...itemId.values()]);
    const issue = await trx
      .insertInto('stockIssue')
      .values({
        ...(issueId ? { stockIssueId: issueId } : {}),
        issueType: 4, docNo: input.issueNo, postingDate: input.postingDate, docDate: input.voucherDate, accountObjectId: input.objectId, objectName: input.objectName || null,
        receiverName: input.receiver || null, address: input.address || null, description: input.reason || null, referenceNote: input.referenceNote || null,
        extra: JSON.stringify({ attached: input.attached, deliveryPlace: input.deliveryPlace }), isPosted: true, postedAt: new Date(), createdBy: actor.user.id,
      })
      .returning('stockIssueId')
      .executeTakeFirstOrThrow();
    let n = 0;
    let totalCost = 0;
    const gl = [];
    for (const l of input.lines) {
      const iid = itemId.get(l.itemCode)!;
      const wid = warehouseId.get(l.warehouseCode)!;
      const u = info(iid, l.unit);
      const mainQty = toMain(l.quantity, u);
      if (!l.lotId) throw badRequest(`${l.itemCode}: chọn phiếu nhập để xuất.`);
      const lot = await sql<{ item_id: string; warehouse_id: string; posting_date: string; doc_no: string }>`SELECT r.item_id::text, r.warehouse_id::text, sr.posting_date::text, sr.doc_no FROM stock_receipt_line r JOIN stock_receipt sr ON sr.stock_receipt_id = r.stock_receipt_id WHERE r.line_id = ${l.lotId}`.execute(trx.withoutPlugins());
      const found = lot.rows[0];
      if (!found || found.item_id !== iid || found.warehouse_id !== wid) throw badRequest(`${l.itemCode}: phiếu nhập đã chọn không có mặt hàng này ở kho này, hãy chọn lại.`);
      if (found.posting_date > input.postingDate) throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} có ngày sau ngày xuất.`);
      const il = await trx
        .insertInto('stockIssueLine')
        .values({
          stockIssueId: issue.stockIssueId, sortOrder: ++n, itemId: iid, itemName: l.itemName, warehouseId: wid, debitAccount: l.debitAccount, creditAccount: l.creditAccount, specCode: l.specCode || null,
          unit: l.unit, quantity: l.quantity, mainUnit: u.mainUnit, conversionRate: u.rate, conversionOperator: u.operator, mainQuantity: mainQty,
          expenseItem: l.expenseItem || null, department: l.department || null, statCode: l.statCode || null, extra: JSON.stringify({ offsetNo: l.offsetNo, loanNo: l.loanNo, objectCode: l.objectCode, objectName: l.objectName }),
        })
        .returning('lineId')
        .executeTakeFirstOrThrow();
      const res = await allocateFifo(trx, il.lineId, iid, wid, mainQty, { layerId: l.lotId });
      if (res.pending > 1e-9) throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} chỉ còn ${round4(mainQty - res.pending)}.`);
      await trx.updateTable('stockIssueLine').set({ costAmount: res.amount, unitCost: l.quantity ? Math.round((res.amount / l.quantity) * 10000) / 10000 : 0, mainUnitCost: mainQty ? Math.round((res.amount / mainQty) * 10000) / 10000 : 0 }).where('lineId', '=', il.lineId).execute();
      totalCost += res.amount;
      const posted = res.amount - totalVat(await issueVat(trx, { issueLineId: il.lineId }));
      gl.push({ refLineId: il.lineId, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: posted, amount: posted, itemId: iid, accountObjectId: input.objectId, description: input.reason || l.itemName, expenseItem: l.expenseItem, department: l.department });
    }
    await trx.updateTable('stockIssue').set({ totalAmount: totalCost, totalQuantity: round4(input.lines.reduce((s, l) => s + l.quantity, 0)) }).where('stockIssueId', '=', issue.stockIssueId).execute();
    await replaceGl(trx, { refType: 'STOCK_ISSUE', refId: issue.stockIssueId, postingDate: input.postingDate, docDate: input.voucherDate, docNo: input.issueNo, currencyCode: 'VND' }, gl);
    return issue.stockIssueId;
  }

  async createIssue(input: StockIssueInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const newId = await this.writeIssue(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: STOCK_ISSUE_NAME, action: 'add', reference: `Số: ${input.issueNo}` }, trx);
      return (await this.loadIssues(trx, [newId]))[0]!;
    });
  }

  async updateIssue(idValue: string, input: StockIssueInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(idValue) ? await this.loadIssues(trx, [idValue]) : [];
      if (!before) throw notFound('Không tìm thấy phiếu xuất kho.');
      const newId = await this.writeIssue(trx, input, actor, idValue);
      await this.audit.record(auditActorOf(actor), { object: STOCK_ISSUE_NAME, action: 'edit', reference: `Số: ${input.issueNo}` }, trx);
      return (await this.loadIssues(trx, [newId]))[0]!;
    });
  }

  async removeIssue(idValue: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [r] = /^\d+$/.test(idValue) ? await this.loadIssues(trx, [idValue]) : [];
      if (!r) throw notFound('Không tìm thấy phiếu xuất kho.');
      await trx.deleteFrom('generalLedger').where('refType', '=', 'STOCK_ISSUE').where('refId', '=', idValue).execute();
      await trx.deleteFrom('stockIssue').where('stockIssueId', '=', idValue).execute();
      await this.audit.record(auditActorOf(actor), { object: STOCK_ISSUE_NAME, action: 'delete', reference: `Số: ${r.issueNo}` }, trx);
    });
  }
}
