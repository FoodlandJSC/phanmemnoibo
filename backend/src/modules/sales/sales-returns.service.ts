import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { computeSalesReturnLine, computeSalesReturnTotals, salesNumberOf, salesReturnNumberOf, SALES_TYPE_OF_RETURN, type SalesReturn, type SalesReturnLine, type SalesReturnSource, type SoldIssue } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import { assertOwnCustomer, ownDocsOf } from '@/common/ownership';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { defaultFund } from '../inventory/funds';
import { replaceGl, type GlEntry } from '../inventory/gl';
import { assertReceiptNotUsed, averageVatShare, insertReceipt, issueVat, vatIn } from '../inventory/stock';
import { SalesVouchersService } from './sales-vouchers.service';
import { firstBy, groupBy } from '@/common/group';

type Trx = Transaction<DB>;
type Conn = Db | Trx;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const str = (max = 255) => z.string().trim().max(max).default('');
const money = z.number().min(0).max(1e15).default(0);
const idStr = z.string().regex(/^\d+$/);

const lineSchema = z.looseObject({
  id: z.string().default(''),
  itemId: z.string().default(''),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: str(500),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.').max(50),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.').max(1e12),
  unitPrice: money,
  discountRate: z.number().min(0).max(100).default(0),
  vatRate: z.number().min(0).max(100).default(0),
  returnAccount: str(20),
  settleAccount: str(20),
  discountAccount: str(20),
  vatAccount: str(20),
  vatDescription: str(500),
  salesVoucherLineId: z.string().nullable().default(null),
  warehouseCode: str(50),
  inventoryAccount: str(20),
  costAccount: str(20),
  unitCost: money,
  lotNo: str(100),
  expiryDate: isoDate.nullable().default(null),
  department: str(50),
  costObject: str(50),
  project: str(50),
  salesContract: str(50),
  statCode: str(50),
});

export const salesReturnSchema = z.looseObject({
  type: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  settlement: z.enum(['offsetDebt', 'cash']),
  isStockIn: z.boolean().default(true),
  priceMode: z.enum(['fromIssue', 'manual']).default('fromIssue'),
  customerId: idStr,
  customerName: str(),
  address: str(500),
  taxCode: str(20),
  partnerId: idStr.nullable().default(null),
  partnerName: str(),
  salesPersonId: idStr.nullable().default(null),
  attached: str(50),
  referenceNote: str(500),
  postingDate: isoDate,
  voucherDate: isoDate,
  description: str(500),
  debitNo: str(50),
  cashNo: str(50),
  receiver: str(),
  receiptNo: str(50),
  deliverer: str(),
  invoiceForm: str(20),
  invoiceSeries: str(20),
  invoiceNo: str(20),
  invoiceDate: isoDate.nullable().default(null),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  exchangeRate: z.number().gt(0).default(1),
  lines: z.array(lineSchema).min(1, 'Nhập ít nhất một dòng hàng.'),
});
export type SalesReturnInput = z.infer<typeof salesReturnSchema>;

const root = (id: string) => id.split('.')[0]!;
const LINE_COLUMNS = new Set(['id', 'itemId', 'itemCode', 'itemName', 'unit', 'quantity', 'unitPrice', 'unitPriceAfterTax', 'amount', 'discountRate', 'discountAmount', 'vatRate', 'vatAmount', 'returnAccount', 'settleAccount', 'discountAccount', 'vatAccount', 'vatDescription', 'salesVoucherLineId', 'department', 'costObject', 'project', 'salesContract', 'statCode', 'warehouseCode', 'inventoryAccount', 'costAccount', 'unitCost', 'costAmount', 'lotNo', 'expiryDate']);

@Injectable()
export class SalesReturnsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly sales: SalesVouchersService,
  ) {}

  private async load(db: Conn, where: { ids?: string[]; from?: string; to?: string; owner?: string | null }): Promise<SalesReturn[]> {
    let q = db.selectFrom('salesReturn as r').leftJoin('accountObject as c', 'c.accountObjectId', 'r.accountObjectId').selectAll('r').select('c.objectCode as customerCode');
    const date = sql<string>`coalesce(r.posting_date, (r.extra->>'postingDate')::date)`;
    if (where.ids) q = q.where('r.salesReturnId', 'in', where.ids);
    if (where.owner) q = q.where('r.createdBy', '=', where.owner);
    if (where.from) q = q.where(date, '>=', where.from);
    if (where.to) q = q.where(date, '<=', where.to);
    const rows = await q.orderBy(date, 'desc').orderBy('r.salesReturnId', 'desc').execute();
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.salesReturnId);
    const lines = await db.selectFrom('salesReturnLine as l').innerJoin('item as i', 'i.itemId', 'l.itemId').selectAll('l').select('i.itemCode').where('l.salesReturnId', 'in', ids).orderBy('l.sortOrder').execute();
    const receipts = await db.selectFrom('stockReceipt').select(['stockReceiptId', 'docNo', 'delivererName', 'salesReturnId']).where('salesReturnId', 'in', ids).execute();
    const receiptLines = receipts.length
      ? await db.selectFrom('stockReceiptLine as rl').innerJoin('warehouse as w', 'w.warehouseId', 'rl.warehouseId').select(['rl.salesReturnLineId', 'rl.debitAccount', 'rl.creditAccount', 'rl.unitCost', 'rl.amount', 'rl.lotNo', 'rl.expiryDate', 'rl.specCode', 'w.warehouseCode']).where('rl.stockReceiptId', 'in', receipts.map((x) => x.stockReceiptId)).execute()
      : [];
    const receiptOf = firstBy(receipts, (x) => x.salesReturnId);
    const linesOf = groupBy(lines, (l) => l.salesReturnId);
    const receiptLineOf = firstBy(receiptLines, (y) => y.salesReturnLineId);
    return rows.map((r) => {
      const e = (r.extra ?? {}) as Record<string, any>;
      const receipt = receiptOf.get(r.salesReturnId);
      const own = (linesOf.get(r.salesReturnId) ?? []).map((l): SalesReturnLine => {
        const x = (l.extra ?? {}) as Record<string, any>;
        const rl = receiptLineOf.get(l.lineId);
        return {
          ...(x as object),
          id: l.lineId, itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, specCode: rl?.specCode ?? x.specCode ?? '', unit: l.unit, quantity: l.quantity, unitPrice: l.unitPriceOc,
          unitPriceAfterTax: Math.round(l.unitPriceOc * (1 + (l.vatRate ?? 0) / 100)), amount: l.amountOc, discountRate: l.discountRate, discountAmount: l.discountAmountOc, vatRate: l.vatRate ?? 0, vatAmount: l.vatAmountOc,
          returnAccount: l.returnAccount, settleAccount: l.creditAccount, discountAccount: l.discountAccount ?? '', vatAccount: l.vatAccount ?? '', vatDescription: l.vatDescription ?? '',
          purchaseGroup: x.purchaseGroup ?? '', incomeExpenseItem: x.incomeExpenseItem ?? '', salesVoucherLineId: l.salesVoucherLineId, salesVoucherNo: x.salesVoucherNo ?? '', salesOrderNo: x.salesOrderNo ?? '',
          loanNo: x.loanNo ?? '', issueNo: x.issueNo ?? '', warehouseCode: rl?.warehouseCode ?? '', inventoryAccount: rl?.debitAccount ?? '', costAccount: rl?.creditAccount ?? '632', unitCost: rl?.unitCost ?? 0, costAmount: rl?.amount ?? 0,
          lotNo: rl?.lotNo ?? '', expiryDate: rl?.expiryDate ?? null, productionOrderNo: x.productionOrderNo ?? '', department: l.department ?? '', costObject: l.costObject ?? '', project: l.project ?? '', salesContract: l.salesContractNo ?? '', statCode: l.statCode ?? '',
        };
      });
      return {
        id: r.salesReturnId, type: r.businessType as SalesReturn['type'], settlement: r.settlementMethod === 'CASH_REFUND' ? 'cash' : 'offsetDebt', isStockIn: r.isStockIn, priceMode: r.receiptPriceMethod === 2 ? 'manual' : 'fromIssue',
        customerId: r.accountObjectId ?? '', customerCode: r.customerCode ?? '', customerName: r.customerName ?? '', address: r.address ?? '', taxCode: r.taxCode ?? '', partnerId: r.agentObjectId, partnerName: e.partnerName ?? '',
        salesPersonId: r.employeeId, attached: e.attached ?? '', referenceNote: r.referenceNote ?? '', postingDate: r.postingDate ?? e.postingDate ?? '', voucherDate: r.docDate ?? e.voucherDate ?? '', description: r.description ?? '',
        debitNo: r.docType === 'SALES_RETURN_DEBIT' ? (r.docNo ?? '') : '', cashNo: r.docType === 'CASH_PAYMENT' ? (r.docNo ?? '') : '', receiver: r.personName ?? '', receiptNo: receipt?.docNo ?? '', deliverer: receipt?.delivererName ?? e.deliverer ?? '',
        invoiceForm: e.invoiceForm ?? '', invoiceSeries: e.invoiceSeries ?? '', invoiceNo: e.invoiceNo ?? '', invoiceDate: e.invoiceDate ?? null, currencyCode: r.currencyCode, exchangeRate: r.exchangeRate, lines: own,
      };
    });
  }

  list(params: { from: string; to: string }, owner: string | null = null) {
    return this.load(this.db, { ...params, owner });
  }

  async get(id: string, owner: string | null = null) {
    const [r] = /^\d+$/.test(id) ? await this.load(this.db, { ids: [id], owner }) : [];
    if (!r) throw notFound('Không tìm thấy chứng từ hàng bán bị trả lại.');
    return r;
  }

  async nextNumbers() {
    return {
      debitNo: await nextNumber(this.db, 'BTL', 4, 0, [{ table: 'sales_return', column: 'doc_no' }]),
      cashNo: await nextNumber(this.db, 'PC', 5, 3896, [{ table: 'purchase_voucher', column: 'doc_no' }, { table: 'cash_voucher', column: 'doc_no' }, { table: 'sales_return', column: 'doc_no' }]),
      receiptNo: await nextNumber(this.db, 'NK', 6, 21000, [{ table: 'purchase_voucher', column: 'voucher_no' }, { table: 'stock_receipt', column: 'doc_no' }]),
    };
  }

  /** Số đã nhận lại theo từng dòng chứng từ bán (trừ chứng từ đang sửa). */
  private async returned(db: Conn, exceptId: string | null) {
    const rows = await sql<{ id: string; qty: string }>`SELECT sales_voucher_line_id::text AS id, SUM(quantity)::text AS qty FROM sales_return_line WHERE sales_voucher_line_id IS NOT NULL ${exceptId ? sql`AND sales_return_id <> ${exceptId}` : sql``} GROUP BY 1`.execute(db.withoutPlugins());
    return new Map(rows.rows.map((r) => [r.id, Number(r.qty)]));
  }

  /** Dòng chứng từ bán còn nhận lại được, để chọn vào chứng từ trả lại. */
  async sources(type: SalesReturn['type'], exceptId?: string, owner: string | null = null): Promise<SalesReturnSource[]> {
    const vouchers = (await this.sales.list({ from: '1900-01-01', to: '2999-12-31' }, owner)).filter((v) => v.type === SALES_TYPE_OF_RETURN[type]);
    const returned = await this.returned(this.db, exceptId ?? null);
    const out: SalesReturnSource[] = [];
    for (const v of vouchers) {
      const parts = new Map<string, typeof v.lines>();
      for (const l of v.lines) if (!l.waiting && l.itemCode) parts.set(root(l.id), [...(parts.get(root(l.id)) ?? []), l]);
      for (const [rootId, list] of parts) {
        let left = list.reduce((s, l) => s + l.quantity, 0) - (returned.get(rootId) ?? 0);
        for (const l of list) {
          const available = Math.min(l.quantity, left);
          left -= available;
          if (available <= 0) continue;
          out.push({
            id: l.id, voucherId: v.id, voucherNo: salesNumberOf(v), postingDate: v.postingDate, voucherDate: v.voucherDate, invoiceNo: v.invoiceNo, customerId: v.customerId, customerName: v.customerName, partnerId: v.partnerId, partnerName: v.partnerName,
            itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, unit: l.unit, warehouseCode: l.warehouseCode, quantity: l.quantity, available, unitPrice: l.isPromotion ? 0 : l.unitPrice, discountRate: l.discountRate, vatRate: l.vatRate,
            salesOrderNo: l.salesOrder, issueNo: v.isIssueStock ? v.issueNo : '', unitCost: l.unitCost, lotNo: l.lotNo, expiryDate: l.expiryDate,
          });
        }
      }
    }
    return out.sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo));
  }

  /** Các lần xuất bán có lô, để chọn "Số phiếu xuất". */
  async soldIssues(owner: string | null = null): Promise<SoldIssue[]> {
    const rows = await sql<{ doc_no: string; item_id: string; item_code: string; customer_id: string | null; warehouse_code: string; unit_cost: string; lot_no: string | null; expiry_date: string | null }>`
      SELECT DISTINCT ON (si.doc_no, il.item_id, a.stock_receipt_line_id) si.doc_no, il.item_id::text, i.item_code, si.account_object_id::text AS customer_id, w.warehouse_code, a.unit_cost::text, r.lot_no, r.expiry_date::text
      FROM stock_issue_allocation a JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id
      JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id JOIN item i ON i.item_id = il.item_id JOIN warehouse w ON w.warehouse_id = il.warehouse_id
      WHERE si.issue_type = 1 ${owner ? sql`AND EXISTS (SELECT 1 FROM sales_voucher v WHERE v.sales_voucher_id = si.sales_voucher_id AND v.created_by = ${owner})` : sql``}
      ORDER BY si.doc_no, il.item_id, a.stock_receipt_line_id`.execute(this.db.withoutPlugins());
    return rows.rows.map((r) => ({ docNo: r.doc_no, itemId: r.item_id, itemCode: r.item_code, customerId: r.customer_id ?? '', warehouseCode: r.warehouse_code, unitCost: Number(r.unit_cost), lotNo: r.lot_no ?? '', expiryDate: r.expiry_date }));
  }

  private async write(trx: Trx, input: SalesReturnInput, actor: Actor, returnId: string | null): Promise<string> {
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    const owner = ownDocsOf(actor);
    const soldLines = input.lines.map((l) => l.salesVoucherLineId).filter((v): v is string => !!v).map(root);
    if (owner && soldLines.length) {
      const other = await sql`SELECT 1 FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id
        WHERE l.line_id = ANY(${soldLines}::bigint[]) AND v.created_by IS DISTINCT FROM ${owner} LIMIT 1`.execute(trx.withoutPlugins());
      if (other.rows.length) throw badRequest('Chỉ nhận trả lại theo chứng từ bán do bạn lập.');
    }
    const cash = input.settlement === 'cash';
    const docNo = cash ? input.cashNo : input.debitNo;
    if (!docNo) throw badRequest(cash ? 'Nhập số phiếu chi.' : 'Nhập số chứng từ.');
    const dupDoc = await sql`SELECT 1 FROM (
        SELECT sales_return_id::text AS id, doc_no FROM sales_return ${cash ? sql`UNION ALL SELECT NULL, doc_no FROM purchase_voucher UNION ALL SELECT NULL, doc_no FROM cash_voucher` : sql``}
      ) t WHERE lower(doc_no) = ${docNo.toLocaleLowerCase('vi')} ${returnId ? sql`AND (id IS NULL OR id <> ${returnId})` : sql``} LIMIT 1`.execute(trx);
    if (dupDoc.rows.length) throw conflict(`${cash ? 'Số phiếu chi' : 'Số chứng từ'} "${docNo}" đã tồn tại.`);
    if (input.isStockIn) {
      if (!input.receiptNo) throw badRequest('Nhập số phiếu nhập.');
      const dup = await sql`SELECT 1 FROM stock_receipt WHERE lower(doc_no) = ${input.receiptNo.toLocaleLowerCase('vi')} ${returnId ? sql`AND (sales_return_id IS NULL OR sales_return_id <> ${returnId})` : sql``} UNION ALL SELECT 1 FROM purchase_voucher WHERE lower(voucher_no) = ${input.receiptNo.toLocaleLowerCase('vi')} LIMIT 1`.execute(trx);
      if (dup.rows.length) throw conflict(`Số phiếu nhập "${input.receiptNo}" đã tồn tại.`);
    }
    const customer = await trx.selectFrom('accountObject').select('isCustomer').where('accountObjectId', '=', input.customerId).executeTakeFirst();
    if (!customer?.isCustomer) throw badRequest('Khách hàng không còn tồn tại trong danh mục.');
    await assertOwnCustomer(trx, actor, input.customerId);
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.salesPersonId) throw badRequest('Chọn NV bán hàng.');
    if (input.salesPersonId && !(await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', input.salesPersonId).where('isEmployee', '=', true).executeTakeFirst())) throw badRequest('NV bán hàng phải là nhân viên đang có trong danh mục.');
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode', 'itemType', 'inventoryAccount', 'salesReturnAccount']).where('itemCode', 'in', [...new Set(input.lines.map((l) => l.itemCode))]).execute();
    const itemBy = new Map(items.map((i) => [i.itemCode, i]));
    const missing = [...new Set(input.lines.map((l) => l.itemCode).filter((c) => !itemBy.has(c)))];
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const whCodes = [...new Set(input.lines.map((l) => l.warehouseCode).filter(Boolean))];
    const wh = whCodes.length ? await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', whCodes).execute() : [];
    const warehouseId = new Map(wh.map((w) => [w.warehouseCode, w.warehouseId]));
    const badWh = whCodes.filter((c) => !warehouseId.has(c));
    if (badWh.length) throw badRequest(`Kho không còn tồn tại: ${badWh.join(', ')}.`);
    const accounts = [...new Set(input.lines.flatMap((l) => [l.returnAccount, l.settleAccount, l.discountAccount, l.vatAccount, l.inventoryAccount, l.costAccount].filter(Boolean)))];
    if (accounts.length) {
      const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts).execute()).map((a) => a.accountNo));
      const unknown = accounts.filter((a) => !found.has(a));
      if (unknown.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${unknown.join(', ')}.`);
    }

    // Chứng từ bán gốc là bắt buộc; không nhận lại quá số đã bán.
    const sold = new Map<string, number>();
    const sourceIds = [...new Set(input.lines.map((l) => (l.salesVoucherLineId ? root(l.salesVoucherLineId) : '')).filter(Boolean))];
    if (sourceIds.length) {
      const rows = await trx.selectFrom('salesVoucherLine').select(['lineId', 'quantity']).where('lineId', 'in', sourceIds).execute();
      for (const r of rows) sold.set(r.lineId, r.quantity);
    }
    const returned = await this.returned(trx, returnId);
    const taken = new Map<string, number>();
    for (const l of input.lines) {
      if (!l.salesVoucherLineId) throw badRequest(`${l.itemCode}: bắt buộc chọn từ chứng từ bán gốc (ô "Nhập số HĐ/số CT bán hàng").`);
      const key = root(l.salesVoucherLineId);
      if (!sold.has(key)) throw badRequest(`${l.itemCode}: dòng chứng từ bán gốc không còn tồn tại.`);
      const total = (taken.get(key) ?? 0) + l.quantity;
      taken.set(key, total);
      const left = sold.get(key)! - (returned.get(key) ?? 0);
      if (total > left + 1e-9) throw badRequest(`${l.itemCode}: chứng từ ${(l as { salesVoucherNo?: string }).salesVoucherNo ?? ''} chỉ còn nhận lại được ${left}.`);
      if (input.isStockIn && itemBy.get(l.itemCode)!.itemType !== 4 && !l.warehouseCode) throw badRequest(`${l.itemCode}: chọn kho nhập lại.`);
    }

    const lines = input.lines.map((l) => {
      const item = itemBy.get(l.itemCode)!;
      const base = { ...l, itemId: item.itemId, unitPriceAfterTax: 0, amount: 0, discountAmount: 0, vatAmount: 0, costAmount: 0, unitCost: input.isStockIn ? l.unitCost : 0 } as unknown as SalesReturnLine;
      return { line: computeSalesReturnLine(base, input.type), item, extra: l as Record<string, unknown> };
    });
    const totals = computeSalesReturnTotals(lines.map((x) => x.line));
    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const fund = cash ? await defaultFund(trx, 'CASH', 'out') : null;
    const first = await trx.selectFrom('salesVoucherLine').select('salesVoucherId').where('lineId', '=', root(input.lines[0]!.salesVoucherLineId!)).executeTakeFirst();
    const values = {
      businessType: input.type, settlementMethod: cash ? 'CASH_REFUND' : 'OFFSET_DEBT', isStockIn: input.isStockIn, receiptPriceMethod: input.priceMode === 'manual' ? 2 : 1,
      salesVoucherId: first?.salesVoucherId ?? null, accountObjectId: input.customerId, customerName: input.customerName || null, taxCode: input.taxCode || null, address: input.address || null,
      agentObjectId: input.type === 1 ? null : input.partnerId, employeeId: input.salesPersonId, currencyCode: input.currencyCode, exchangeRate: rate,
      totalAmountOc: totals.goodsAmount, totalAmount: vnd(totals.goodsAmount), totalDiscountOc: totals.discountAmount, totalDiscount: vnd(totals.discountAmount),
      totalVatOc: totals.vatAmount, totalVat: vnd(totals.vatAmount), totalPaymentOc: totals.payableAmount, totalPayment: vnd(totals.payableAmount),
      docType: cash ? 'CASH_PAYMENT' : 'SALES_RETURN_DEBIT', docNo, postingDate: input.postingDate, docDate: input.voucherDate, personName: input.receiver || null, description: input.description || null,
      referenceNote: input.referenceNote || null, fundId: fund?.fundId ?? null,
      extra: JSON.stringify({ attached: input.attached, partnerName: input.partnerName, deliverer: input.deliverer, invoiceForm: input.invoiceForm, invoiceSeries: input.invoiceSeries, invoiceNo: input.invoiceNo, invoiceDate: input.invoiceDate }),
    };
    let id = returnId;
    if (id) {
      await assertReceiptNotUsed(trx, { salesReturnId: id }, 'Hàng nhập lại theo chứng từ này đã được xuất, không sửa hoặc xóa được.');
      await trx.deleteFrom('stockReceipt').where('salesReturnId', '=', id).execute();
      await trx.deleteFrom('salesReturnLine').where('salesReturnId', '=', id).execute();
      await trx.updateTable('salesReturn').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('salesReturnId', '=', id).execute();
    } else {
      id = (await trx.insertInto('salesReturn').values({ ...values, isPosted: true, postedAt: new Date(), createdBy: actor.user.id }).returning('salesReturnId').executeTakeFirstOrThrow()).salesReturnId;
    }
    const lineIds: string[] = [];
    let order = 0;
    for (const { line: l, item, extra } of lines) {
      const fixed = Object.fromEntries(Object.entries(extra).filter(([k]) => !LINE_COLUMNS.has(k)));
      const row = await trx.insertInto('salesReturnLine').values({
        salesReturnId: id, sortOrder: ++order, salesVoucherLineId: root(l.salesVoucherLineId!), itemId: l.itemId, itemName: l.itemName,
        returnAccount: l.returnAccount || item.salesReturnAccount || '5213', creditAccount: l.settleAccount || (cash ? fund!.accountNo : '131'), unit: l.unit, quantity: l.quantity,
        unitPriceOc: l.unitPrice, amountOc: l.amount, amount: vnd(l.amount), discountRate: l.discountRate, discountAmountOc: l.discountAmount, discountAmount: vnd(l.discountAmount), discountAccount: l.discountAccount || null,
        vatDescription: l.vatDescription || null, vatRate: l.vatRate, vatAmountOc: l.vatAmount, vatAmount: vnd(l.vatAmount), vatAccount: l.vatAccount || null,
        department: l.department || null, costObject: l.costObject || null, project: l.project || null, salesContractNo: l.salesContract || null, statCode: l.statCode || null,
        extra: JSON.stringify(fixed),
      }).returning('lineId').executeTakeFirstOrThrow();
      lineIds.push(row.lineId);
    }
    if (input.isStockIn) {
      const stock = lines.map((x, i) => ({ ...x, lineId: lineIds[i]! })).filter((x) => x.item.itemType !== 4);
      if (stock.length) {
        // Phần thuế trong giá nhập lại theo đúng lô đã bán; không tìm được thì suy từ thuế suất của dòng.
        const vat = new Map<string, number>();
        for (const x of stock) {
          const sold = x.line.salesVoucherLineId ? await issueVat(trx, { salesVoucherLineId: root(x.line.salesVoucherLineId) }) : [];
          const share = sold.length ? averageVatShare(sold) : x.line.vatRate / (100 + x.line.vatRate);
          vat.set(x.lineId, vatIn(x.line.costAmount, share));
        }
        await insertReceipt(trx, { receiptType: 3, docNo: input.receiptNo, postingDate: input.postingDate, docDate: input.voucherDate, accountObjectId: input.customerId, objectName: input.customerName, delivererName: input.deliverer, description: 'Nhập kho hàng bán bị trả lại', salesReturnId: id, createdBy: actor.user.id },
          stock.map((x) => ({
            itemId: x.line.itemId, itemName: x.line.itemName, warehouseId: warehouseId.get(x.line.warehouseCode)!, debitAccount: x.line.inventoryAccount || x.item.inventoryAccount || '156', creditAccount: x.line.costAccount || '632',
            specCode: x.line.specCode, unit: x.line.unit, quantity: x.line.quantity, amount: x.line.costAmount, vatAmount: vat.get(x.lineId), lotNo: x.line.lotNo, expiryDate: x.line.expiryDate, salesReturnLineId: x.lineId, statCode: x.line.statCode,
          })));
      }
    }
    await this.postGl(trx, id!);
    return id!;
  }

  /** Bút toán từ chứng từ đã lưu: trả lại, chiết khấu, thuế, giá vốn nhập lại. */
  private async postGl(trx: Trx, id: string) {
    const [r] = await this.load(trx, { ids: [id] });
    if (!r) return;
    const cash = r.settlement === 'cash';
    const fund = cash ? await defaultFund(trx, 'CASH', 'out') : null;
    const vnd = (oc: number) => Math.round(oc * r.exchangeRate);
    const items = await trx.selectFrom('item').select(['itemId', 'itemType']).where('itemId', 'in', r.lines.map((l) => l.itemId)).execute();
    const service = new Set(items.filter((i) => i.itemType === 4).map((i) => i.itemId));
    const entries: GlEntry[] = [];
    const received = await trx.selectFrom('stockReceiptLine').select(['salesReturnLineId', 'vatAmount']).where('salesReturnLineId', 'in', r.lines.map((l) => l.id)).execute();
    const vatOfLine = new Map(received.map((x) => [x.salesReturnLineId!, x.vatAmount]));
    for (const l of r.lines) {
      const settle = l.settleAccount || (cash ? fund!.accountNo : '131');
      const onFund = fund && settle === fund.accountNo;
      const base = { refLineId: l.id, accountObjectId: r.customerId, employeeId: r.salesPersonId, itemId: l.itemId, description: r.description || l.itemName, department: l.department, project: l.project, costObject: l.costObject };
      if (l.amount > 0 && l.returnAccount) entries.push({ ...base, debitAccount: l.returnAccount, creditAccount: settle, amountOc: l.amount, amount: vnd(l.amount), creditFundId: onFund ? fund.fundId : null });
      if (l.discountAmount > 0 && l.discountAccount) entries.push({ ...base, debitAccount: settle, creditAccount: l.discountAccount, amountOc: l.discountAmount, amount: vnd(l.discountAmount), debitFundId: onFund ? fund.fundId : null });
      if (l.vatAmount > 0) entries.push({ ...base, debitAccount: l.vatAccount || '33311', creditAccount: settle, amountOc: l.vatAmount, amount: vnd(l.vatAmount), creditFundId: onFund ? fund.fundId : null });
      if (r.isStockIn && !service.has(l.itemId) && l.costAmount > 0 && l.inventoryAccount && l.costAccount) {
        const cost = l.costAmount - (vatOfLine.get(l.id) ?? 0);
        entries.push({ ...base, debitAccount: l.inventoryAccount, creditAccount: l.costAccount, amountOc: cost, amount: cost });
      }
    }
    await replaceGl(trx, { refType: 'SALES_RETURN', refId: id, postingDate: r.postingDate, docDate: r.voucherDate, docNo: salesReturnNumberOf(r), currencyCode: r.currencyCode }, entries);
  }

  async create(input: SalesReturnInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Hàng bán bị trả lại', action: 'add', reference: `Số: ${salesReturnNumberOf(input as never)}` }, trx);
      return (await this.load(trx, { ids: [id] }))[0]!;
    });
  }

  async update(id: string, input: SalesReturnInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id], owner: ownDocsOf(actor) }) : [];
      if (!before) throw notFound('Không tìm thấy chứng từ hàng bán bị trả lại.');
      await this.write(trx, input, actor, id);
      const [after] = await this.load(trx, { ids: [id] });
      const labels: Record<string, string> = { debitNo: 'Số chứng từ', cashNo: 'Số phiếu chi', receiptNo: 'Số phiếu nhập', postingDate: 'Ngày hạch toán', customerName: 'Khách hàng', description: 'Diễn giải', settlement: 'Hình thức' };
      const diff = Object.keys(labels).filter((k) => String((before as unknown as Record<string, unknown>)[k] ?? '') !== String((after as unknown as Record<string, unknown>)[k] ?? '')).map((k) => `- ${labels[k]}: ${(before as unknown as Record<string, unknown>)[k]} → ${(after as unknown as Record<string, unknown>)[k]}`);
      if (JSON.stringify(before.lines.map(({ id: _i, ...l }) => l)) !== JSON.stringify(after!.lines.map(({ id: _i, ...l }) => l))) diff.push('- Đã sửa các dòng hàng.');
      await this.audit.record(auditActorOf(actor), { object: 'Hàng bán bị trả lại', action: 'edit', reference: `Số: ${salesReturnNumberOf(after!)}`, detail: diff.join('\n') || undefined }, trx);
      return after!;
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [r] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id], owner: ownDocsOf(actor) }) : [];
      if (!r) throw notFound('Không tìm thấy chứng từ hàng bán bị trả lại.');
      await assertReceiptNotUsed(trx, { salesReturnId: id }, 'Hàng nhập lại theo chứng từ này đã được xuất, không sửa hoặc xóa được.');
      await trx.deleteFrom('generalLedger').where('refType', '=', 'SALES_RETURN').where('refId', '=', id).execute();
      await trx.deleteFrom('salesReturn').where('salesReturnId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Hàng bán bị trả lại', action: 'delete', reference: `Số: ${salesReturnNumberOf(r)}` }, trx);
    });
  }
}
