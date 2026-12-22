import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { computeReturnLine, computeReturnTotals, PURCHASE_COST_ACCOUNT, returnNumberOf, type PurchaseReturn, type PurchaseReturnLine, type ReturnSource } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { defaultFund } from '../inventory/funds';
import { replaceGl, type GlEntry } from '../inventory/gl';
import { allocateFifo, round4, toMain, unitInfo, vatIn, vatShare } from '../inventory/stock';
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
  warehouseCode: str(50),
  lotId: idStr.nullable().default(null),
  debitAccount: str(20),
  creditAccount: str(20),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.').max(50),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.').max(1e12),
  unitPrice: money,
  vatRate: z.number().min(0).max(100).default(0),
  vatDescription: str(500),
  vatAccount: str(20),
  purchaseVoucherLineId: z.string().nullable().default(null),
  purchaseContract: str(50),
  loanNo: str(50),
  statCode: str(50),
  department: str(50),
  project: str(50),
});

export const purchaseReturnSchema = z.looseObject({
  settlement: z.enum(['offsetDebt', 'cash']),
  isStockOut: z.boolean().default(false),
  supplierId: idStr,
  supplierName: str(),
  supplierAddress: str(500),
  supplierTaxCode: str(20),
  buyerId: idStr.nullable().default(null),
  referenceNote: str(500),
  postingDate: isoDate,
  voucherDate: isoDate,
  issueNo: str(50),
  debitNo: str(50),
  description: str(500),
  cashNo: str(50),
  payer: str(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  exchangeRate: z.number().gt(0).default(1),
  lines: z.array(lineSchema).min(1, 'Nhập ít nhất một dòng hàng.'),
});
export type PurchaseReturnInput = z.infer<typeof purchaseReturnSchema>;

const HEADER_COLUMNS = new Set(['id', 'settlement', 'isStockOut', 'supplierId', 'supplierCode', 'supplierName', 'supplierAddress', 'supplierTaxCode', 'buyerId', 'referenceNote', 'postingDate', 'voucherDate', 'cashNo', 'debitNo', 'description', 'payer', 'currencyCode', 'exchangeRate', 'lines', 'issueNo']);
const LINE_COLUMNS = new Set(['id', 'itemId', 'itemCode', 'itemName', 'warehouseCode', 'lotId', 'receiptNo', 'unitCost', 'debitAccount', 'creditAccount', 'unit', 'quantity', 'unitPrice', 'unitPriceAfterTax', 'amount', 'vatDescription', 'vatRate', 'vatAmount', 'vatAccount', 'lotNo', 'expiryDate', 'purchaseVoucherLineId', 'purchaseContract', 'loanNo', 'statCode', 'department', 'project']);

@Injectable()
export class PurchaseReturnsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async load(db: Conn, where: { ids?: string[]; from?: string; to?: string }): Promise<PurchaseReturn[]> {
    let q = db.selectFrom('purchaseReturn as r').leftJoin('accountObject as c', 'c.accountObjectId', 'r.accountObjectId').selectAll('r').select('c.objectCode as supplierCode');
    const date = sql<string>`coalesce(r.posting_date, (r.extra->>'postingDate')::date)`;
    if (where.ids) q = q.where('r.purchaseReturnId', 'in', where.ids);
    if (where.from) q = q.where(date, '>=', where.from);
    if (where.to) q = q.where(date, '<=', where.to);
    const rows = await q.orderBy(date, 'desc').orderBy('r.purchaseReturnId', 'desc').execute();
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.purchaseReturnId);
    const lines = await db.selectFrom('purchaseReturnLine as l').innerJoin('item as i', 'i.itemId', 'l.itemId').selectAll('l').select('i.itemCode').where('l.purchaseReturnId', 'in', ids).orderBy('l.sortOrder').execute();
    const issues = await db.selectFrom('stockIssue').select(['stockIssueId', 'docNo', 'purchaseReturnId']).where('purchaseReturnId', 'in', ids).execute();
    const issueLines = issues.length
      ? await db.selectFrom('stockIssueLine as il').innerJoin('warehouse as w', 'w.warehouseId', 'il.warehouseId').select(['il.lineId', 'il.purchaseReturnLineId', 'w.warehouseCode', 'il.mainQuantity', 'il.quantity', 'il.specCode']).where('il.stockIssueId', 'in', issues.map((i) => i.stockIssueId)).execute()
      : [];
    const allocations = issueLines.length
      ? await db.selectFrom('stockIssueAllocation as a').innerJoin('stockReceiptLine as r', 'r.lineId', 'a.stockReceiptLineId').innerJoin('stockReceipt as sr', 'sr.stockReceiptId', 'r.stockReceiptId')
          .select(['a.stockIssueLineId', 'a.stockReceiptLineId', 'a.unitCost', 'r.lotNo', 'r.expiryDate', 'sr.docNo as receiptNo']).where('a.stockIssueLineId', 'in', issueLines.map((l) => l.lineId)).orderBy('a.allocationId').execute()
      : [];
    const issueOf = firstBy(issues, (x) => x.purchaseReturnId);
    const linesOf = groupBy(lines, (l) => l.purchaseReturnId);
    const issueLineOf = firstBy(issueLines, (y) => y.purchaseReturnLineId);
    const allocationOf = firstBy(allocations, (a) => a.stockIssueLineId);
    return rows.map((r) => {
      const e = (r.extra ?? {}) as Record<string, any>;
      const issue = issueOf.get(r.purchaseReturnId);
      const own = (linesOf.get(r.purchaseReturnId) ?? []).map((l): PurchaseReturnLine => {
        const x = (l.extra ?? {}) as Record<string, any>;
        const il = issueLineOf.get(l.lineId);
        const alloc = il ? allocationOf.get(il.lineId) : undefined;
        const factor = il && il.mainQuantity > 0 ? il.quantity / il.mainQuantity : 1;
        return {
          ...(x as object),
          id: l.lineId, itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, warehouseCode: il?.warehouseCode ?? '', lotId: alloc?.stockReceiptLineId ?? null, receiptNo: alloc?.receiptNo ?? '',
          unitCost: alloc ? round4(alloc.unitCost / (factor || 1)) : 0, debitAccount: l.debitAccount, creditAccount: l.creditAccount, specCode: il?.specCode ?? x.specCode ?? '', unit: l.unit, quantity: l.quantity,
          unitPrice: l.unitPriceOc, unitPriceAfterTax: Math.round(l.unitPriceOc * (1 + (l.vatRate ?? 0) / 100)), amount: l.amountOc, vatDescription: l.vatDescription ?? '', vatRate: l.vatRate ?? 0, vatAmount: l.vatAmountOc, vatAccount: l.vatAccount ?? '',
          purchaseGroup: x.purchaseGroup ?? '', lotNo: alloc?.lotNo ?? '', expiryDate: alloc?.expiryDate ?? null, purchaseVoucherLineId: l.purchaseVoucherLineId, purchaseVoucherNo: x.purchaseVoucherNo ?? '', purchaseInvoiceNo: x.purchaseInvoiceNo ?? '',
          purchaseInvoiceDate: x.purchaseInvoiceDate ?? null, purchaseOrderNo: x.purchaseOrderNo ?? '', offsetDocNo: x.offsetDocNo ?? '', purchaseContract: l.purchaseContractNo ?? '', loanNo: l.loanAgreementNo ?? '', statCode: l.statCode ?? '',
          expenseItem: x.expenseItem ?? '', department: l.department ?? '', costObject: x.costObject ?? '', project: l.project ?? '', salesOrder: x.salesOrder ?? '', salesContract: x.salesContract ?? '',
        };
      });
      return {
        ...(e.header as object),
        id: r.purchaseReturnId, settlement: r.settlementMethod === 'CASH_RECEIPT' ? 'cash' : 'offsetDebt', isStockOut: r.isStockOut, supplierId: r.accountObjectId ?? '', supplierCode: r.supplierCode ?? '', supplierName: r.vendorName ?? '',
        supplierAddress: r.address ?? '', supplierTaxCode: r.taxCode ?? '', buyerId: r.employeeId, attached: e.header?.attached ?? '', referenceNote: r.referenceNote ?? '', postingDate: r.postingDate ?? e.postingDate ?? '', voucherDate: r.docDate ?? e.voucherDate ?? '',
        issueNo: issue?.docNo ?? '', receiver: e.header?.receiver ?? '', issueReason: e.header?.issueReason ?? '', debitNo: r.docType === 'PURCHASE_RETURN_DEBIT' ? (r.docNo ?? '') : '', description: r.description ?? '',
        cashNo: r.docType === 'CASH_RECEIPT' ? (r.docNo ?? '') : '', payer: r.personName ?? '', cashReason: e.header?.cashReason ?? '', invoiceForm: e.header?.invoiceForm ?? '', invoiceSeries: e.header?.invoiceSeries ?? '', invoiceNo: e.header?.invoiceNo ?? '',
        invoiceDate: e.header?.invoiceDate ?? null, invoicePaymentMethod: e.header?.invoicePaymentMethod ?? '', bankAccount: e.header?.bankAccount ?? '', printList: !!e.header?.printList, listNo: e.header?.listNo ?? '', listDate: e.header?.listDate ?? null,
        commonItemName: e.header?.commonItemName ?? '', currencyCode: r.currencyCode, exchangeRate: r.exchangeRate, lines: own,
      } as PurchaseReturn;
    });
  }

  list(params: { from: string; to: string }) {
    return this.load(this.db, params);
  }

  async get(id: string) {
    const [r] = /^\d+$/.test(id) ? await this.load(this.db, { ids: [id] }) : [];
    if (!r) throw notFound('Không tìm thấy chứng từ trả lại hàng mua.');
    return r;
  }

  async nextNumbers() {
    return {
      issueNo: await nextNumber(this.db, 'XK', 6, 65500, [{ table: 'stock_issue', column: 'doc_no' }]),
      cashNo: await nextNumber(this.db, 'PT', 5, 3500, [{ table: 'sales_voucher', column: 'cash_no' }, { table: 'cash_voucher', column: 'doc_no' }, { table: 'purchase_return', column: 'doc_no' }]),
      debitNo: await nextNumber(this.db, 'MTL', 5, 0, [{ table: 'purchase_return', column: 'doc_no' }]),
      invoiceNo: await nextNumber(this.db, '', 7, 100, [{ table: 'invoice', column: 'invoice_no' }]),
    };
  }

  private async returned(db: Conn, exceptId: string | null) {
    const rows = await sql<{ id: string; qty: string }>`SELECT purchase_voucher_line_id::text AS id, SUM(quantity)::text AS qty FROM purchase_return_line WHERE purchase_voucher_line_id IS NOT NULL ${exceptId ? sql`AND purchase_return_id <> ${exceptId}` : sql``} GROUP BY 1`.execute(db.withoutPlugins());
    return new Map(rows.rows.map((r) => [r.id, Number(r.qty)]));
  }

  /** Dòng chứng từ mua còn trả được. Trả trong kho thì tối đa bằng số lô đó còn tồn. */
  async sources(isStockOut: boolean, exceptId?: string): Promise<ReturnSource[]> {
    const rows = await sql<Record<string, string | null>>`
      SELECT l.line_id::text AS id, pv.purchase_voucher_id::text AS voucher_id, COALESCE(pv.voucher_no, pv.doc_no, '') AS voucher_no,
             COALESCE(pv.voucher_posting_date, pv.posting_date)::text AS posting_date, COALESCE(pv.voucher_date, pv.doc_date)::text AS voucher_date,
             COALESCE(inv.invoice_no, '') AS invoice_no, inv.invoice_date::text AS invoice_date, pv.currency_code, pv.exchange_rate::text, pv.account_object_id::text AS supplier_id, COALESCE(pv.vendor_name, '') AS supplier_name,
             l.item_id::text, i.item_code, l.item_name, l.unit, w.warehouse_code, l.quantity::text,
             CASE WHEN l.quantity > 0 THEN ROUND((l.amount_oc - l.discount_amount_oc) / l.quantity, 4) ELSE 0 END::text AS unit_price, COALESCE(l.vat_rate, 0)::text AS vat_rate, COALESCE(po.order_no, '') AS po_no,
             srl.line_id::text AS lot_id, srl.unit_cost::text AS unit_cost, srl.lot_no, srl.expiry_date::text,
             CASE WHEN srl.line_id IS NULL THEN NULL ELSE (sl.remaining_quantity * CASE WHEN srl.main_quantity > 0 THEN srl.quantity / srl.main_quantity ELSE 1 END)::text END AS remaining
      FROM purchase_voucher_line l JOIN purchase_voucher pv ON pv.purchase_voucher_id = l.purchase_voucher_id JOIN item i ON i.item_id = l.item_id
      LEFT JOIN invoice inv ON inv.invoice_id = pv.purchase_invoice_id LEFT JOIN purchase_order po ON po.purchase_order_id = l.purchase_order_id
      LEFT JOIN stock_receipt_line srl ON srl.purchase_voucher_line_id = l.line_id LEFT JOIN warehouse w ON w.warehouse_id = srl.warehouse_id LEFT JOIN v_stock_layer sl ON sl.stock_receipt_line_id = srl.line_id
      ORDER BY COALESCE(pv.voucher_date, pv.doc_date) DESC, pv.purchase_voucher_id DESC, l.sort_order`.execute(this.db.withoutPlugins());
    const returned = await this.returned(this.db, exceptId ?? null);
    const out: ReturnSource[] = [];
    for (const r of rows.rows) {
      const notReturned = Number(r.quantity) - (returned.get(r.id!) ?? 0);
      const available = !isStockOut ? notReturned : r.lot_id ? Math.min(notReturned, Number(r.remaining)) : 0;
      if (available <= 0) continue;
      out.push({
        id: r.id!, voucherId: r.voucher_id!, voucherNo: r.voucher_no!, postingDate: r.posting_date!, voucherDate: r.voucher_date!, invoiceNo: r.invoice_no!, invoiceDate: r.invoice_no ? (r.invoice_date ?? null) : null, currencyCode: r.currency_code!, exchangeRate: Number(r.exchange_rate),
        supplierId: r.supplier_id ?? '', supplierName: r.supplier_name!, itemId: r.item_id!, itemCode: r.item_code!, itemName: r.item_name!, unit: r.unit!, warehouseCode: r.warehouse_code ?? '', quantity: Number(r.quantity), available: round4(available), unitPrice: Number(r.unit_price),
        vatRate: Number(r.vat_rate), purchaseOrderNo: r.po_no!, lotId: r.lot_id ?? null, unitCost: Number(r.unit_cost ?? 0), lotNo: r.lot_no ?? '', expiryDate: r.expiry_date ?? null,
      });
    }
    return out;
  }

  private async write(trx: Trx, input: PurchaseReturnInput, actor: Actor, returnId: string | null): Promise<string> {
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    const cash = input.settlement === 'cash';
    const lower = (s: string) => s.toLocaleLowerCase('vi');
    if (input.isStockOut) {
      if (!input.issueNo) throw badRequest('Nhập số phiếu xuất.');
      const dup = await trx.selectFrom('stockIssue').select('stockIssueId').where(sql<boolean>`lower(doc_no) = ${lower(input.issueNo)}`).$if(!!returnId, (q) => q.where((eb) => eb.or([eb('purchaseReturnId', 'is', null), eb('purchaseReturnId', '<>', returnId!)]))).executeTakeFirst();
      if (dup) throw conflict(`Số phiếu xuất "${input.issueNo}" đã tồn tại.`);
    } else if (!cash) {
      if (!input.debitNo) throw badRequest('Nhập số chứng từ.');
    }
    const docNo = cash ? input.cashNo : input.isStockOut ? null : input.debitNo;
    if (cash && !input.cashNo) throw badRequest('Nhập số phiếu thu.');
    if (docNo) {
      const dup = await sql`SELECT 1 FROM (SELECT purchase_return_id::text AS id, doc_no FROM purchase_return ${cash ? sql`UNION ALL SELECT NULL, cash_no FROM sales_voucher UNION ALL SELECT NULL, doc_no FROM cash_voucher` : sql``}) t
        WHERE lower(doc_no) = ${lower(docNo)} ${returnId ? sql`AND (id IS NULL OR id <> ${returnId})` : sql``} LIMIT 1`.execute(trx);
      if (dup.rows.length) throw conflict(`${cash ? 'Số phiếu thu' : 'Số chứng từ'} "${docNo}" đã tồn tại.`);
    }
    const supplier = await trx.selectFrom('accountObject').select('isVendor').where('accountObjectId', '=', input.supplierId).executeTakeFirst();
    if (!supplier?.isVendor) throw badRequest('Nhà cung cấp không còn tồn tại trong danh mục.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.buyerId) throw badRequest('Chọn NV mua hàng.');
    for (const l of input.lines) if (!l.purchaseVoucherLineId) throw badRequest(`${l.itemCode}: bắt buộc chọn từ chứng từ mua gốc.`);
    if (input.buyerId && !(await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', input.buyerId).where('isEmployee', '=', true).executeTakeFirst())) throw badRequest('NV mua hàng phải là nhân viên đang có trong danh mục.');
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode', 'itemType', 'inventoryAccount']).where('itemCode', 'in', [...new Set(input.lines.map((l) => l.itemCode))]).execute();
    const itemBy = new Map(items.map((i) => [i.itemCode, i]));
    const missing = [...new Set(input.lines.map((l) => l.itemCode).filter((c) => !itemBy.has(c)))];
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const whCodes = [...new Set(input.lines.map((l) => l.warehouseCode).filter(Boolean))];
    const wh = whCodes.length ? await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', whCodes).execute() : [];
    const warehouseId = new Map(wh.map((w) => [w.warehouseCode, w.warehouseId]));
    const badWh = whCodes.filter((c) => !warehouseId.has(c));
    if (badWh.length) throw badRequest(`Kho không còn tồn tại: ${badWh.join(', ')}.`);
    const fund = cash ? await defaultFund(trx, 'CASH', 'in') : null;
    const lines = input.lines.map((l) => {
      const item = itemBy.get(l.itemCode)!;
      const computed = computeReturnLine({ ...l, itemId: item.itemId, unitPriceAfterTax: 0, amount: 0, vatAmount: 0 } as unknown as PurchaseReturnLine);
      const debit = computed.debitAccount || (cash ? fund!.accountNo : '331');
      const credit = computed.creditAccount || (input.isStockOut ? item.inventoryAccount || '156' : '');
      return { line: { ...computed, debitAccount: debit, creditAccount: credit }, item, extra: l as Record<string, unknown> };
    });
    const accounts = [...new Set(lines.flatMap((x) => [x.line.debitAccount, x.line.creditAccount, x.line.vatAccount].filter(Boolean)))];
    if (accounts.length) {
      const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts).execute()).map((a) => a.accountNo));
      const unknown = accounts.filter((a) => !found.has(a));
      if (unknown.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${unknown.join(', ')}.`);
    }
    for (const x of lines) if (!x.line.creditAccount) throw badRequest(`${x.line.itemCode}: nhập TK Có (kho hoặc chi phí).`);

    // Số đã mua, không trả quá.
    const sourceIds = [...new Set(input.lines.map((l) => l.purchaseVoucherLineId).filter((v): v is string => !!v))];
    const bought = new Map<string, number>();
    if (sourceIds.length) for (const r of await trx.selectFrom('purchaseVoucherLine').select(['lineId', 'quantity']).where('lineId', 'in', sourceIds).execute()) bought.set(r.lineId, r.quantity);
    const returned = await this.returned(trx, returnId);
    const taken = new Map<string, number>();
    for (const l of input.lines) {
      if (!l.purchaseVoucherLineId) continue;
      if (!bought.has(l.purchaseVoucherLineId)) throw badRequest(`${l.itemCode}: dòng chứng từ mua gốc không còn tồn tại.`);
      const total = (taken.get(l.purchaseVoucherLineId) ?? 0) + l.quantity;
      taken.set(l.purchaseVoucherLineId, total);
      const left = bought.get(l.purchaseVoucherLineId)! - (returned.get(l.purchaseVoucherLineId) ?? 0);
      if (total > left + 1e-9) throw badRequest(`${l.itemCode}: chứng từ ${(l as { purchaseVoucherNo?: string }).purchaseVoucherNo ?? ''} chỉ còn trả được ${left}.`);
    }

    const totals = computeReturnTotals(lines.map((x) => x.line));
    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const withDoc = !!docNo;
    const first = input.lines.find((l) => l.purchaseVoucherLineId);
    const firstVoucher = first ? await trx.selectFrom('purchaseVoucherLine').select('purchaseVoucherId').where('lineId', '=', first.purchaseVoucherLineId!).executeTakeFirst() : undefined;
    const header = Object.fromEntries(Object.entries(input).filter(([k]) => !HEADER_COLUMNS.has(k)));
    const values = {
      settlementMethod: cash ? 'CASH_RECEIPT' : 'OFFSET_DEBT', isStockOut: input.isStockOut, purchaseVoucherId: firstVoucher?.purchaseVoucherId ?? null, accountObjectId: input.supplierId, vendorName: input.supplierName || null,
      taxCode: input.supplierTaxCode || null, address: input.supplierAddress || null, employeeId: input.buyerId, currencyCode: input.currencyCode, exchangeRate: rate,
      totalAmountOc: totals.goodsAmount, totalAmount: vnd(totals.goodsAmount), totalVatOc: totals.vatAmount, totalVat: vnd(totals.vatAmount), totalPaymentOc: totals.payableAmount, totalPayment: vnd(totals.payableAmount),
      docType: withDoc ? (cash ? 'CASH_RECEIPT' : 'PURCHASE_RETURN_DEBIT') : null, docNo: docNo || null, postingDate: withDoc ? input.postingDate : null, docDate: withDoc ? input.voucherDate : null,
      personName: input.payer || null, description: input.description || null, referenceNote: input.referenceNote || null, fundId: cash ? fund!.fundId : null,
      extra: JSON.stringify({ postingDate: input.postingDate, voucherDate: input.voucherDate, header }),
    };
    let id = returnId;
    if (id) {
      await trx.deleteFrom('stockIssue').where('purchaseReturnId', '=', id).execute();
      await trx.deleteFrom('purchaseReturnLine').where('purchaseReturnId', '=', id).execute();
      await trx.updateTable('purchaseReturn').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('purchaseReturnId', '=', id).execute();
    } else {
      id = (await trx.insertInto('purchaseReturn').values({ ...values, isPosted: true, postedAt: new Date(), createdBy: actor.user.id }).returning('purchaseReturnId').executeTakeFirstOrThrow()).purchaseReturnId;
    }
    const lineIds: string[] = [];
    let order = 0;
    for (const { line: l, extra } of lines) {
      const fixed = Object.fromEntries(Object.entries(extra).filter(([k]) => !LINE_COLUMNS.has(k)));
      const row = await trx.insertInto('purchaseReturnLine').values({
        purchaseReturnId: id, sortOrder: ++order, purchaseVoucherLineId: l.purchaseVoucherLineId, itemId: l.itemId, itemName: l.itemName, debitAccount: l.debitAccount, creditAccount: l.creditAccount, unit: l.unit, quantity: l.quantity,
        unitPriceOc: l.unitPrice, amountOc: l.amount, amount: vnd(l.amount), vatDescription: l.vatDescription || null, vatRate: l.vatRate, vatAmountOc: l.vatAmount, vatAmount: vnd(l.vatAmount), vatAccount: l.vatAccount || null,
        department: l.department || null, project: l.project || null, purchaseContractNo: l.purchaseContract || null, loanAgreementNo: l.loanNo || null, statCode: l.statCode || null, extra: JSON.stringify(fixed),
      }).returning('lineId').executeTakeFirstOrThrow();
      lineIds.push(row.lineId);
    }

    if (input.isStockOut) {
      const stock = lines.map((x, i) => ({ ...x, lineId: lineIds[i]! })).filter((x) => x.item.itemType !== 4);
      if (stock.length) {
        const info = await unitInfo(trx, stock.map((x) => x.line.itemId));
        const issue = await trx.insertInto('stockIssue').values({
          issueType: 5, docNo: input.issueNo, postingDate: input.postingDate, docDate: input.voucherDate, accountObjectId: input.supplierId, objectName: input.supplierName || null,
          receiverName: String((input as Record<string, unknown>).receiver ?? '') || null, address: input.supplierAddress || null, description: String((input as Record<string, unknown>).issueReason ?? '') || input.description || null,
          referenceNote: input.referenceNote || null, purchaseReturnId: id, isPosted: true, postedAt: new Date(), createdBy: actor.user.id,
        }).returning('stockIssueId').executeTakeFirstOrThrow();
        let n = 0;
        for (const x of stock) {
          const l = x.line;
          if (!l.warehouseCode) throw badRequest(`${l.itemCode}: chọn kho xuất.`);
          if (!l.lotId) throw badRequest(`${l.itemCode}: chọn phiếu nhập để xuất trả.`);
          const u = info(l.itemId, l.unit);
          const mainQty = toMain(l.quantity, u);
          const lot = await sql<{ item_id: string; warehouse_id: string; posting_date: string; doc_no: string }>`SELECT r.item_id::text, r.warehouse_id::text, sr.posting_date::text, sr.doc_no FROM stock_receipt_line r JOIN stock_receipt sr ON sr.stock_receipt_id = r.stock_receipt_id WHERE r.line_id = ${l.lotId}`.execute(trx.withoutPlugins());
          const found = lot.rows[0];
          if (!found || found.item_id !== l.itemId || found.warehouse_id !== warehouseId.get(l.warehouseCode)) throw badRequest(`${l.itemCode}: phiếu nhập đã chọn không có mặt hàng này ở kho này, hãy chọn lại.`);
          if (found.posting_date > input.postingDate) throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} có ngày sau ngày xuất.`);
          const il = await trx.insertInto('stockIssueLine').values({
            stockIssueId: issue.stockIssueId, sortOrder: ++n, purchaseReturnLineId: x.lineId, itemId: l.itemId, itemName: l.itemName, warehouseId: warehouseId.get(l.warehouseCode)!, debitAccount: l.debitAccount, creditAccount: l.creditAccount,
            specCode: l.specCode || null, unit: l.unit, quantity: l.quantity, mainUnit: u.mainUnit, conversionRate: u.rate, conversionOperator: u.operator, mainQuantity: mainQty, statCode: l.statCode || null, department: l.department || null,
          }).returning('lineId').executeTakeFirstOrThrow();
          const res = await allocateFifo(trx, il.lineId, l.itemId, warehouseId.get(l.warehouseCode)!, mainQty, { layerId: l.lotId, maxDate: input.postingDate });
          if (res.pending > 1e-9) throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} chỉ còn ${round4(mainQty - res.pending)}, hàng đã bán thì không trả được.`);
          await sql`UPDATE stock_issue_line SET cost_amount = ${res.amount}, unit_cost = ${mainQty > 0 ? Math.round((res.amount / l.quantity) * 10000) / 10000 : 0}, main_unit_cost = ${mainQty > 0 ? Math.round((res.amount / mainQty) * 10000) / 10000 : 0} WHERE line_id = ${il.lineId}`.execute(trx);
        }
        await sql`UPDATE stock_issue SET total_amount = (SELECT COALESCE(SUM(cost_amount), 0) FROM stock_issue_line WHERE stock_issue_id = ${issue.stockIssueId}), total_quantity = (SELECT COALESCE(SUM(main_quantity), 0) FROM stock_issue_line WHERE stock_issue_id = ${issue.stockIssueId}) WHERE stock_issue_id = ${issue.stockIssueId}`.execute(trx);
      }
    }
    await this.postGl(trx, id!);
    return id!;
  }

  /**
   * Giá trị hàng từng dòng đã lấy khỏi kho (chưa thuế), tách thành tiền hàng theo giá lúc mua và phần phí vận chuyển, chi phí
   * mua hàng nằm trong giá lô. Lô đã chuyển kho thì lần ngược về dòng mua gốc. Dòng không xuất kho thì không có mặt ở đây.
   */
  private async returnedCosts(trx: Trx, returnId: string) {
    const rows = await sql<{ line_id: string; cogs_account: string | null; quantity: string; cost: string; lot_vat: string; lot_amount: string; fees: string | null; goods: string | null; bought: string | null }>`
      WITH RECURSIVE chain AS (
        SELECT a.allocation_id, a.stock_receipt_line_id AS receipt_id FROM stock_issue_allocation a
        JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id
        JOIN purchase_return_line rl ON rl.line_id = il.purchase_return_line_id
        WHERE rl.purchase_return_id = ${returnId}
        UNION ALL
        SELECT c.allocation_id, t.stock_receipt_line_id FROM chain c
        JOIN stock_receipt_line r ON r.line_id = c.receipt_id
        JOIN stock_issue_allocation t ON t.stock_issue_line_id = r.transfer_issue_line_id
      ), bought AS (
        SELECT c.allocation_id, src.main_quantity, pvl.amount - pvl.discount_amount AS goods, pvl.shipping_amount + pvl.purchase_cost_amount AS fees
        FROM chain c
        JOIN stock_receipt_line src ON src.line_id = c.receipt_id
        JOIN purchase_voucher_line pvl ON pvl.line_id = src.purchase_voucher_line_id
      )
      SELECT il.purchase_return_line_id::text AS line_id, i.cogs_account, a.quantity::text AS quantity, a.amount::text AS cost,
             lot.vat_amount::text AS lot_vat, lot.amount::text AS lot_amount, b.fees::text AS fees, b.goods::text AS goods, b.main_quantity::text AS bought
      FROM stock_issue_allocation a
      JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id
      JOIN purchase_return_line rl ON rl.line_id = il.purchase_return_line_id
      JOIN item i ON i.item_id = il.item_id
      JOIN stock_receipt_line lot ON lot.line_id = a.stock_receipt_line_id
      LEFT JOIN bought b ON b.allocation_id = a.allocation_id
      WHERE rl.purchase_return_id = ${returnId}`.execute(trx.withoutPlugins());
    const byLine = new Map<string, { account: string; goods: number; fee: number }>();
    for (const r of rows.rows) {
      const cost = Number(r.cost);
      const exVat = cost - vatIn(cost, vatShare(Number(r.lot_vat), Number(r.lot_amount)));
      const bought = Number(r.bought ?? 0);
      const fee = Number(r.fees ?? 0) > 0 && bought > 0 ? Math.max(0, exVat - Math.round((Number(r.quantity) * Number(r.goods)) / bought)) : 0;
      const sum = byLine.get(r.line_id) ?? { account: r.cogs_account || '632', goods: 0, fee: 0 };
      sum.goods += exVat - fee;
      sum.fee += fee;
      byLine.set(r.line_id, sum);
    }
    return byLine;
  }

  /**
   * Bút toán: giảm công nợ (hoặc thu tiền) theo giá trả, đối ứng kho / chi phí và thuế đầu vào. Hàng xuất kho trả lại thì TK
   * kho giảm đúng giá lúc mua, phần chênh với giá trả vào giá vốn; phí mua của hàng trả lại cũng vào giá vốn.
   */
  private async postGl(trx: Trx, id: string) {
    const [r] = await this.load(trx, { ids: [id] });
    if (!r) return;
    const cash = r.settlement === 'cash';
    const fund = cash ? await defaultFund(trx, 'CASH', 'in') : null;
    const vnd = (oc: number) => Math.round(oc * r.exchangeRate);
    const oc = (amount: number) => Math.round((amount / r.exchangeRate) * 100) / 100;
    const entries: GlEntry[] = [];
    const costs = await this.returnedCosts(trx, id);
    for (const l of r.lines) {
      const debit = l.debitAccount || (cash ? fund!.accountNo : '331');
      const onFund = !!fund && debit === fund.accountNo;
      const base = { refLineId: l.id, accountObjectId: r.supplierId, employeeId: r.buyerId, itemId: l.itemId, description: r.description || l.itemName, expenseItem: l.expenseItem, department: l.department, project: l.project, costObject: l.costObject };
      const refund = { ...base, debitAccount: debit, debitFundId: onFund ? fund.fundId : null };
      const cost = l.creditAccount ? costs.get(l.id) : undefined;
      // Dương: trả với giá thấp hơn giá mua (lỗ); âm: cao hơn (giảm giá vốn).
      const gap = cost ? cost.goods - vnd(l.amount) : 0;
      if (l.amount > 0 && l.creditAccount) {
        const above = Math.max(0, -gap);
        const stock = vnd(l.amount) - above;
        if (stock > 0) entries.push({ ...refund, creditAccount: l.creditAccount, amountOc: above ? oc(stock) : l.amount, amount: stock });
        if (above > 0) entries.push({ ...refund, creditAccount: cost!.account, amountOc: oc(above), amount: above, description: 'Giá trả lại cao hơn giá mua' });
      }
      if (gap > 0) entries.push({ ...base, debitAccount: cost!.account, creditAccount: l.creditAccount, amountOc: oc(gap), amount: gap, description: 'Giá trả lại thấp hơn giá mua' });
      if (l.vatAmount > 0) entries.push({ ...refund, creditAccount: l.vatAccount || '1331', amountOc: l.vatAmount, amount: vnd(l.vatAmount) });
      if (cost && cost.fee > 0) entries.push({ ...base, debitAccount: cost.account, creditAccount: PURCHASE_COST_ACCOUNT, amountOc: oc(cost.fee), amount: cost.fee, description: 'Phí mua hàng của hàng trả lại' });
    }
    await replaceGl(trx, { refType: 'PURCHASE_RETURN', refId: id, postingDate: r.postingDate, docDate: r.voucherDate, docNo: returnNumberOf(r), currencyCode: r.currencyCode }, entries);
  }

  async create(input: PurchaseReturnInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      const [created] = await this.load(trx, { ids: [id] });
      await this.audit.record(auditActorOf(actor), { object: 'Trả lại hàng mua', action: 'add', reference: `Số: ${returnNumberOf(created!)}` }, trx);
      return created!;
    });
  }

  async update(id: string, input: PurchaseReturnInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id] }) : [];
      if (!before) throw notFound('Không tìm thấy chứng từ trả lại hàng mua.');
      await this.write(trx, input, actor, id);
      const [after] = await this.load(trx, { ids: [id] });
      const labels: Record<string, string> = { issueNo: 'Số phiếu xuất', debitNo: 'Số chứng từ', cashNo: 'Số phiếu thu', postingDate: 'Ngày hạch toán', supplierName: 'Nhà cung cấp', description: 'Diễn giải', settlement: 'Hình thức' };
      const diff = Object.keys(labels).filter((k) => String((before as unknown as Record<string, unknown>)[k] ?? '') !== String((after as unknown as Record<string, unknown>)[k] ?? '')).map((k) => `- ${labels[k]}: ${(before as unknown as Record<string, unknown>)[k]} → ${(after as unknown as Record<string, unknown>)[k]}`);
      if (JSON.stringify(before.lines.map(({ id: _i, ...l }) => l)) !== JSON.stringify(after!.lines.map(({ id: _i, ...l }) => l))) diff.push('- Đã sửa các dòng hàng.');
      await this.audit.record(auditActorOf(actor), { object: 'Trả lại hàng mua', action: 'edit', reference: `Số: ${returnNumberOf(after!)}`, detail: diff.join('\n') || undefined }, trx);
      return after!;
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [r] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id] }) : [];
      if (!r) throw notFound('Không tìm thấy chứng từ trả lại hàng mua.');
      await trx.deleteFrom('generalLedger').where('refType', '=', 'PURCHASE_RETURN').where('refId', '=', id).execute();
      await trx.deleteFrom('purchaseReturn').where('purchaseReturnId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Trả lại hàng mua', action: 'delete', reference: `Số: ${returnNumberOf(r)}` }, trx);
    });
  }
}
