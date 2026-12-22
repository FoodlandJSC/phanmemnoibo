import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { computeSalesLine, computeSalesTotals, isSalesIssued, salesNumberOf, splitSalesLine, type AvailableLot, type LotAllocation, type SalesVoucherLine } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import { todayIso } from '@/common/today';
import { assertOwnCustomer, ownDocsOf } from '@/common/ownership';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { rememberPrices } from '../inventory/customer-prices';
import { defaultFund } from '../inventory/funds';
import { replaceGl, type GlEntry } from '../inventory/gl';
import { allocateFifo, issueVat, toMain, unitCostOf, unitInfo, vatIn } from '../inventory/stock';
import { StockQueryService } from '../inventory/stock-query.service';
import { anyId, firstBy, groupBy } from '@/common/group';
import { deliveryDays, voucherLockReason } from './sales-lock';

type Trx = Transaction<DB>;
type Conn = Db | Trx;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const optDate = isoDate.nullable().default(null);
const str = (max = 255) => z.string().trim().max(max).default('');
const money = z.number().min(0).max(1e15).default(0);
const id = z.string().regex(/^\d+$/);

const lineSchema = z.object({
  id: z.string().default(''),
  itemId: z.string().default(''),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: str(500),
  warehouseCode: str(50),
  isPromotion: z.boolean().default(false),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.').max(50),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.').max(1e12),
  specCode: str(100),
  unitPrice: money,
  unitPriceAfterTax: money,
  amount: money,
  discountRate: z.number().min(0).max(100).default(0),
  discountAmount: money,
  vatRate: z.number().min(0).max(100).default(0),
  vatAmount: money,
  debitAccount: str(20),
  revenueAccount: str(20),
  discountAccount: str(20),
  vatDescription: str(500),
  vatAccount: str(20),
  vatOffsetDocNo: str(50),
  exportTaxBase: money,
  exportTaxRate: money,
  exportTaxAmount: money,
  exportTaxAccount: str(20),
  lotId: id.nullable().default(null),
  receiptNo: str(50),
  waiting: z.boolean().default(false),
  costAccount: str(20),
  inventoryAccount: str(20),
  unitCost: money,
  costAmount: money,
  lotNo: str(100),
  expiryDate: optDate,
  costOffsetDocNo: str(50),
  department: str(50),
  project: str(50),
  salesOrder: str(50),
  salesOrderLineId: id.nullable().default(null),
  salesContract: str(50),
  costObject: str(50),
  statCode: str(50),
  statOffsetDocNo: str(50),
  loanNo: str(50),
});

export const salesVoucherSchema = z.object({
  type: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  isPaid: z.boolean(),
  paymentMethod: z.enum(['cash', 'transfer']).default('cash'),
  isIssueStock: z.boolean().default(false),
  withInvoice: z.boolean().default(false),
  isInvoiced: z.boolean().default(false),
  voucherNo: str(50),
  cashNo: str(50),
  postingDate: isoDate,
  voucherDate: isoDate,
  issueNo: str(50),
  issuePostingDate: isoDate.or(z.literal('')).default(''),
  issueDate: isoDate.or(z.literal('')).default(''),
  customerId: id.or(z.literal('')).default(''),
  customerName: str(),
  taxCode: str(20),
  contactName: str(),
  address: str(500),
  salesPersonId: id.nullable().default(null),
  partnerId: id.nullable().default(null),
  partnerName: str(),
  description: str(500),
  referenceNote: str(500),
  attached: str(100),
  payer: str(),
  payReason: str(500),
  receiver: str(),
  issueReason: str(500),
  bankAccount: str(100),
  buyerName: str(),
  paymentText: str(50),
  invoiceForm: str(20),
  invoiceSeries: str(20),
  invoiceNo: str(20),
  invoiceDate: optDate,
  paymentTerm: z.string().trim().max(50).nullable().default(null),
  creditDays: z.number().int().min(0).max(3650).nullable().default(null),
  dueDate: optDate,
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  exchangeRate: z.number().gt(0).default(1),
  printList: z.boolean().default(false),
  listNo: str(50),
  listDate: optDate,
  commonItemName: str(255),
  deliveryPlace: str(500),
  otherTerms: str(1000),
  contractNo: str(50),
  contractDate: optDate,
  receivingPlace: str(500),
  billOfLadingNo: str(50),
  containerNo: str(50),
  carrier: str(255),
  lines: z.array(lineSchema).min(1, 'Nhập ít nhất một dòng hàng.'),
});
export type SalesVoucherInput = z.infer<typeof salesVoucherSchema>;

const EXTRA_KEYS = ['attached', 'partnerId', 'partnerName', 'payReason', 'receiver', 'issueReason', 'buyerName', 'paymentText', 'printList', 'listNo', 'listDate', 'commonItemName', 'deliveryPlace', 'otherTerms', 'contractNo', 'contractDate', 'receivingPlace', 'billOfLadingNo', 'containerNo', 'carrier'] as const;
const LINE_EXTRA_KEYS = ['exportTaxBase', 'exportTaxRate', 'exportTaxAmount', 'exportTaxAccount', 'costOffsetDocNo', 'statOffsetDocNo', 'loanNo', 'salesOrder'] as const;

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const ref = (v: { isPaid: boolean; voucherNo: string; cashNo: string }) => `Số: ${salesNumberOf(v)}`;
const rootId = (lineId: string) => lineId.split('.')[0]!;

@Injectable()
export class SalesVouchersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly stock: StockQueryService,
  ) {}

  /* ---------- Đọc ---------- */

  private async load(db: Conn, where: { ids?: string[]; from?: string; to?: string; owner?: string | null }) {
    let q = db
      .selectFrom('salesVoucher as v')
      .leftJoin('accountObject as c', 'c.accountObjectId', 'v.accountObjectId')
      .leftJoin('invoice as inv', 'inv.invoiceId', 'v.invoiceId')
      .selectAll('v')
      .select(['c.objectCode as customerCode', 'inv.invoiceForm', 'inv.invoiceSeries', 'inv.invoiceNo', 'inv.invoiceDate', 'inv.bankAccountNo as invBank']);
    if (where.ids) q = q.where('v.salesVoucherId', 'in', where.ids);
    if (where.owner) q = q.where('v.createdBy', '=', where.owner);
    if (where.from) q = q.where(sql<string>`coalesce(v.posting_date, (v.extra->>'postingDate')::date)`, '>=', where.from);
    if (where.to) q = q.where(sql<string>`coalesce(v.posting_date, (v.extra->>'postingDate')::date)`, '<=', where.to);
    const vouchers = await q.orderBy(sql`coalesce(v.posting_date, (v.extra->>'postingDate')::date)`, 'desc').orderBy('v.salesVoucherId', 'desc').execute();
    if (vouchers.length === 0) return [];
    const ids = vouchers.map((v) => v.salesVoucherId);
    const lines = await db
      .selectFrom('salesVoucherLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .leftJoin('warehouse as w', 'w.warehouseId', 'l.warehouseId')
      .leftJoin('salesOrder as so', 'so.salesOrderId', 'l.salesOrderId')
      .selectAll('l')
      .select(['i.itemCode', 'i.mainUnit', 'w.warehouseCode', 'so.orderNo as linkedOrderNo'])
      .where('l.salesVoucherId', '=', anyId(ids))
      .orderBy('l.sortOrder')
      .execute();
    const issues = await db.selectFrom('stockIssue').selectAll().where('salesVoucherId', '=', anyId(ids)).execute();
    const issueLines = issues.length
      ? await db
          .selectFrom('stockIssueLine as il')
          .select(['il.lineId', 'il.stockIssueId', 'il.salesVoucherLineId', 'il.quantity', 'il.mainQuantity', 'il.unitCost', 'il.mainUnitCost', 'il.costAmount', 'il.isWaitingStock', 'il.debitAccount', 'il.creditAccount'])
          .where('il.stockIssueId', '=', anyId(issues.map((i) => i.stockIssueId)))
          .execute()
      : [];
    const allocations = issueLines.length
      ? await db
          .selectFrom('stockIssueAllocation as a')
          .innerJoin('stockReceiptLine as r', 'r.lineId', 'a.stockReceiptLineId')
          .innerJoin('stockReceipt as sr', 'sr.stockReceiptId', 'r.stockReceiptId')
          .select(['a.allocationId', 'a.stockIssueLineId', 'a.stockReceiptLineId', 'a.quantity', 'a.unitCost', 'a.amount', 'r.lotNo', 'r.expiryDate', 'sr.docNo as receiptNo'])
          .where('a.stockIssueLineId', '=', anyId(issueLines.map((l) => l.lineId)))
          .orderBy('a.allocationId')
          .execute()
      : [];
    const linesOf = groupBy(lines, (l) => l.salesVoucherId);
    const issueOf = firstBy(issues, (i) => i.salesVoucherId);
    const issueLineOf = firstBy(issueLines, (l) => l.salesVoucherLineId);
    const allocationsOf = groupBy(allocations, (a) => a.stockIssueLineId);
    const { today, days } = await deliveryDays(db, vouchers.map((v) => v.salesVoucherId));
    return vouchers.map((v) => ({
      ...this.shape(v, linesOf.get(v.salesVoucherId) ?? [], issueOf.get(v.salesVoucherId), issueLineOf, allocationsOf),
      lockedReason: voucherLockReason(days.get(v.salesVoucherId), today),
    }));
  }

  private shape(v: any, lines: any[], issue: any, issueLineOf: Map<string | null, any>, allocationsOf: Map<string, any[]>) {
    const extra = (v.extra ?? {}) as Record<string, any>;
    const paid = v.paymentStatus === 'PAID';
    const base = {
      id: v.salesVoucherId as string,
      type: v.businessType,
      isPaid: paid,
      paymentMethod: v.paymentMethod === 'BANK' ? 'transfer' : 'cash',
      isIssueStock: v.isIssueStock,
      withInvoice: v.isWithInvoice,
      isInvoiced: v.isInvoiced,
      voucherNo: v.voucherNo ?? '',
      cashNo: v.cashNo ?? '',
      postingDate: v.postingDate ?? extra.postingDate ?? '',
      voucherDate: v.docDate ?? extra.voucherDate ?? '',
      issueNo: issue?.docNo ?? '',
      issuePostingDate: issue?.postingDate ?? '',
      issueDate: issue?.docDate ?? '',
      customerId: v.accountObjectId ?? '',
      customerCode: v.customerCode ?? '',
      customerName: v.customerName ?? '',
      taxCode: v.taxCode ?? '',
      contactName: v.contactName ?? '',
      address: v.address ?? '',
      salesPersonId: v.employeeId,
      partnerId: extra.partnerId ?? null,
      partnerName: extra.partnerName ?? '',
      description: v.description ?? '',
      referenceNote: v.referenceNote ?? '',
      attached: extra.attached ?? '',
      payer: v.personName ?? '',
      payReason: extra.payReason ?? '',
      receiver: extra.receiver ?? '',
      issueReason: extra.issueReason ?? '',
      bankAccount: v.invBank ?? extra.bankAccount ?? '',
      buyerName: extra.buyerName ?? '',
      paymentText: extra.paymentText ?? '',
      invoiceForm: v.invoiceForm ?? extra.invoiceForm ?? '',
      invoiceSeries: v.invoiceSeries ?? extra.invoiceSeries ?? '',
      invoiceNo: v.invoiceNo ?? extra.invoiceNo ?? '',
      invoiceDate: v.invoiceDate ?? extra.invoiceDate ?? null,
      paymentTerm: v.paymentTerm,
      creditDays: v.dueDays,
      dueDate: v.dueDate,
      currencyCode: v.currencyCode,
      exchangeRate: v.exchangeRate,
      printList: !!extra.printList,
      listNo: extra.listNo ?? '',
      listDate: extra.listDate ?? null,
      commonItemName: extra.commonItemName ?? '',
      deliveryPlace: extra.deliveryPlace ?? '',
      otherTerms: extra.otherTerms ?? '',
      contractNo: extra.contractNo ?? '',
      contractDate: extra.contractDate ?? null,
      receivingPlace: extra.receivingPlace ?? '',
      billOfLadingNo: extra.billOfLadingNo ?? '',
      containerNo: extra.containerNo ?? '',
      carrier: extra.carrier ?? '',
    };
    const out: SalesVoucherLine[] = [];
    for (const l of lines) {
      const e = (l.extra ?? {}) as Record<string, any>;
      const il = issue ? issueLineOf.get(l.lineId) : undefined;
      const lineBase: SalesVoucherLine = {
        id: l.lineId,
        itemId: l.itemId,
        itemCode: l.itemCode,
        itemName: l.itemName,
        warehouseCode: l.warehouseCode ?? '',
        isPromotion: l.isPromotion,
        unit: l.unit,
        quantity: l.quantity,
        specCode: l.specCode ?? '',
        unitPrice: l.unitPriceOc,
        unitPriceAfterTax: l.unitPriceAfterTaxOc,
        amount: l.amountOc,
        discountRate: l.discountRate,
        discountAmount: l.discountAmountOc,
        vatRate: l.vatRate ?? 0,
        vatAmount: l.vatAmountOc,
        debitAccount: l.debitAccount ?? '',
        revenueAccount: l.revenueAccount ?? '',
        discountAccount: l.discountAccount ?? '',
        vatDescription: l.vatDescription ?? '',
        vatAccount: l.vatAccount ?? '',
        vatOffsetDocNo: l.vatOffsetDocNo ?? '',
        exportTaxBase: Number(e.exportTaxBase ?? 0),
        exportTaxRate: Number(e.exportTaxRate ?? 0),
        exportTaxAmount: Number(e.exportTaxAmount ?? 0),
        exportTaxAccount: e.exportTaxAccount ?? '',
        lotId: null,
        receiptNo: '',
        waiting: false,
        costAccount: il?.debitAccount ?? '',
        inventoryAccount: il?.creditAccount ?? '',
        unitCost: 0,
        costAmount: 0,
        lotNo: '',
        expiryDate: null,
        costOffsetDocNo: e.costOffsetDocNo ?? '',
        department: l.department ?? '',
        project: l.project ?? '',
        // Số đơn lấy theo liên kết thật; chứng từ lập qua API chỉ gửi dòng đơn nên không có số trong phần phụ.
        salesOrder: l.linkedOrderNo ?? e.salesOrder ?? '',
        salesOrderLineId: l.salesOrderLineId,
        salesContract: l.salesContractNo ?? '',
        costObject: l.costObject ?? '',
        statCode: l.statCode ?? '',
        statOffsetDocNo: e.statOffsetDocNo ?? '',
        loanNo: e.loanNo ?? '',
      };
      if (!il) {
        out.push(lineBase);
        continue;
      }
      // Dòng xuất có thể nhận nhiều phiếu nhập (và còn phần chờ hàng): trả về mỗi phần một dòng, tiền chia theo số lượng.
      const own = allocationsOf.get(il.lineId) ?? [];
      const perLine = il.mainQuantity > 0 ? l.quantity / il.mainQuantity : 1;
      const parts: SalesVoucherLine[] = own.map((a, index) => ({
        ...lineBase,
        id: index === 0 ? lineBase.id : `${lineBase.id}.${index}`,
        quantity: round4(a.quantity * perLine),
        lotId: a.stockReceiptLineId,
        receiptNo: a.receiptNo,
        unitCost: a.quantity > 0 ? round4((a.amount / a.quantity) / perLine) : 0,
        costAmount: a.amount,
        lotNo: a.lotNo ?? '',
        expiryDate: a.expiryDate,
      }));
      const allocated = own.reduce((s, a) => s + a.quantity, 0);
      const pending = round4(il.mainQuantity - allocated);
      if (pending > 0) parts.push({ ...lineBase, id: parts.length === 0 ? lineBase.id : `${lineBase.id}.w`, quantity: round4(pending * perLine), waiting: true });
      if (parts.length === 1) {
        const only = parts[0]!;
        out.push(computeKeep({ ...only, quantity: lineBase.quantity, amount: lineBase.amount, discountAmount: lineBase.discountAmount, vatAmount: lineBase.vatAmount, exportTaxAmount: lineBase.exportTaxAmount, exportTaxBase: lineBase.exportTaxBase }));
      } else {
        out.push(...splitSalesLine(lineBase, parts));
      }
    }
    return { ...base, lines: out };
  }

  /** `owner`: chỉ lấy chứng từ do người này lập (xem `ownDocsOf`). */
  list(params: { from: string; to: string }, owner: string | null = null) {
    return this.load(this.db, { ...params, owner });
  }

  async get(idValue: string, owner: string | null = null) {
    const [voucher] = /^\d+$/.test(idValue) ? await this.load(this.db, { ids: [idValue], owner }) : [];
    if (!voucher) throw notFound('Không tìm thấy chứng từ bán hàng.');
    return voucher;
  }

  async nextNumbers() {
    const cash = [{ table: 'sales_voucher', column: 'cash_no' }, { table: 'cash_voucher', column: 'doc_no' }, { table: 'purchase_return', column: 'doc_no' }];
    return {
      voucherNo: await nextNumber(this.db, 'B', 6, 63000, [{ table: 'sales_voucher', column: 'voucher_no' }]),
      cashNo: await nextNumber(this.db, 'PT', 5, 3500, cash),
      bankNo: await nextNumber(this.db, 'BC', 5, 1200, cash),
      issueNo: await nextNumber(this.db, 'XK', 6, 65500, [{ table: 'stock_issue', column: 'doc_no' }]),
    };
  }

  /** Chứng từ bán chưa có phiếu xuất, còn hàng cần xuất, chưa trả lại, chưa giao xong. */
  async pendingIssue(owner: string | null = null) {
    const rows = await sql<{ id: string }>`
      SELECT v.sales_voucher_id::text AS id FROM sales_voucher v
      WHERE NOT v.is_issue_stock ${owner ? sql`AND v.created_by = ${owner}` : sql``}
        AND EXISTS (SELECT 1 FROM sales_voucher_line l JOIN item i ON i.item_id = l.item_id AND i.item_type <> 4 WHERE l.sales_voucher_id = v.sales_voucher_id)
        AND NOT EXISTS (SELECT 1 FROM sales_return_line r JOIN sales_voucher_line l ON l.line_id = r.sales_voucher_line_id WHERE l.sales_voucher_id = v.sales_voucher_id)
      ORDER BY v.sales_voucher_id DESC`.execute(this.db.withoutPlugins());
    return rows.rows.length ? this.load(this.db, { ids: rows.rows.map((r) => r.id) }) : [];
  }

  /**
   * Giá điền sẵn cho khách: giá đã bán hoặc đã báo gần nhất, ghi sau thắng.
   * Chỉ lấy giá theo đơn vị chính (unit rỗng): dòng mới lập theo đơn vị chính, giá thùng không được điền vào dòng gói.
   */
  async customerPrices(customerId: string, actor: Actor) {
    if (!/^\d+$/.test(customerId)) return {};
    await assertOwnCustomer(this.db, actor, customerId);
    const rows = await this.db.selectFrom('customerPrice').select(['itemId', 'unitPrice', 'updatedAt']).where('accountObjectId', '=', customerId).where((eb) => eb.or([eb('unit', 'is', null), eb('unit', '=', '')])).orderBy('updatedAt').execute();
    return Object.fromEntries(rows.map((r) => [r.itemId, r.unitPrice]));
  }

  /* ---------- Lô còn tồn, chờ hàng về ---------- */

  /** `exceptKind`: chứng từ đang sửa thuộc loại nào, để cộng trả lại đúng số nó đang giữ. */
  async availableLots(itemId: string, exceptVoucherId?: string, exceptKind?: string): Promise<AvailableLot[]> {
    const item = await this.db.selectFrom('item').select(['itemId', 'mainUnit']).where('itemId', '=', itemId).executeTakeFirst();
    if (!item) return [];
    const lots = await this.stock.lots(item.itemId, [], { onlyRemaining: false });
    const back = new Map<string, number>();
    if (exceptVoucherId && /^\d+$/.test(exceptVoucherId)) {
      const rows = await sql<{ lot: string; qty: string }>`
        SELECT a.stock_receipt_line_id::text AS lot, SUM(a.quantity)::text AS qty FROM stock_issue_allocation a
        JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id
        WHERE ${sql.ref(exceptKind === 'purchaseReturn' ? 'si.purchase_return_id' : exceptKind === 'issue' ? 'si.stock_issue_id' : 'si.sales_voucher_id')} = ${exceptVoucherId} GROUP BY a.stock_receipt_line_id`.execute(this.db.withoutPlugins());
      for (const r of rows.rows) back.set(r.lot, Number(r.qty));
    }
    return lots
      .map((l): AvailableLot => {
        const remaining = round4(l.remaining + (back.get(l.id) ?? 0));
        return { id: l.id, receiptNo: l.receiptNo, receiptDate: l.receiptDate, warehouseCode: l.warehouseCode, unit: item.mainUnit, receivedQuantity: l.quantity, remaining, unitCost: l.unitCost, costBeforeTax: l.costBeforeTax, costTax: l.costTax, costShipping: l.costShipping, price: l.costBeforeTax ?? Math.round(l.unitCost * (1 - l.vatShare)), value: Math.round(remaining * l.unitCost), lotNo: l.lotNo, expiryDate: l.expiryDate };
      })
      .filter((l) => l.remaining > 0)
      .sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') || a.receiptDate.localeCompare(b.receiptDate));
  }

  async waiting(owner: string | null = null) {
    const rows = await sql<{ line_id: string; voucher_id: string; pending: string; ratio: string; item_id: string; item_code: string; item_name: string; unit: string; warehouse_code: string; issue_no: string; order_date: string; customer_name: string | null; employee_id: string | null; voucher_no: string | null; cash_no: string | null; is_paid: boolean }>`
      SELECT il.line_id::text AS line_id, v.sales_voucher_id::text AS voucher_id, p.pending_quantity::text AS pending,
             CASE WHEN il.main_quantity > 0 THEN (il.quantity / il.main_quantity)::text ELSE '1' END AS ratio,
             il.item_id::text, i.item_code, il.item_name, il.unit, w.warehouse_code, si.doc_no AS issue_no, COALESCE(v.doc_date, v.posting_date) AS order_date,
             v.customer_name, v.employee_id::text, v.voucher_no, v.cash_no, (v.payment_status = 'PAID') AS is_paid, il.sales_voucher_line_id::text AS sv_line
      FROM v_issue_pending_allocation p
      JOIN stock_issue_line il ON il.line_id = p.stock_issue_line_id
      JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id AND si.issue_type = 1
      JOIN sales_voucher v ON v.sales_voucher_id = si.sales_voucher_id
      JOIN item i ON i.item_id = il.item_id
      JOIN warehouse w ON w.warehouse_id = il.warehouse_id
      ${owner ? sql`WHERE v.created_by = ${owner}` : sql``}
      ORDER BY COALESCE(v.doc_date, v.posting_date), COALESCE(NULLIF(v.voucher_no, ''), v.cash_no)`.execute(this.db.withoutPlugins());
    const lines = rows.rows.map((r) => ({
      id: (r as unknown as { sv_line: string }).sv_line,
      voucherId: r.voucher_id,
      voucherNo: r.is_paid ? (r.cash_no ?? '') : (r.voucher_no ?? ''),
      issueNo: r.issue_no,
      orderDate: r.order_date,
      customerName: r.customer_name ?? '',
      salesPersonId: r.employee_id,
      itemId: r.item_id,
      itemCode: r.item_code,
      itemName: r.item_name,
      unit: r.unit,
      warehouseCode: r.warehouse_code,
      quantity: round4(Number(r.pending) * Number(r.ratio)),
    }));
    const itemIds = [...new Set(lines.map((l) => l.itemId))];
    const lots: (AvailableLot & { itemId: string })[] = [];
    for (const itemId of itemIds) {
      const wanted = new Set(lines.filter((l) => l.itemId === itemId).map((l) => l.warehouseCode));
      const unit = lines.find((l) => l.itemId === itemId)!.unit;
      for (const lot of await this.availableLots(itemId)) if (wanted.has(lot.warehouseCode)) lots.push({ ...lot, unit, itemId });
    }
    return { lines, lots };
  }

  /** Gán phiếu nhập cho các dòng đang chờ hàng. Giá bán, tiền hàng không đổi; phần chưa đủ vẫn chờ. */
  async allocate(allocations: LotAllocation[], actor: Actor) {
    const wanted = allocations.filter((a) => a.quantity > 0);
    await this.db.transaction().execute(async (trx) => {
      const owner = ownDocsOf(actor);
      const ids = [...new Set(wanted.map((a) => a.voucherId).filter((v) => /^\d+$/.test(v)))];
      if (owner && ids.length) {
        const own = await trx.selectFrom('salesVoucher').select('salesVoucherId').where('salesVoucherId', '=', anyId(ids)).where('createdBy', '=', owner).execute();
        if (own.length !== ids.length) throw notFound('Không tìm thấy chứng từ bán hàng.');
      }
      const touched = new Set<string>();
      for (const a of wanted) {
        const svLineId = rootId(a.lineId);
        const il = await sql<{ line_id: string; item_id: string; warehouse_id: string; quantity: string; main_quantity: string; stock_issue_id: string; sales_voucher_id: string; item_code: string }>`
          SELECT il.line_id::text, il.item_id::text, il.warehouse_id::text, il.quantity::text, il.main_quantity::text, il.stock_issue_id::text, si.sales_voucher_id::text, i.item_code
          FROM stock_issue_line il JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id JOIN item i ON i.item_id = il.item_id
          WHERE il.sales_voucher_line_id = ${svLineId} AND si.sales_voucher_id = ${a.voucherId} FOR UPDATE OF il`.execute(trx.withoutPlugins());
        const line = il.rows[0];
        if (!line) throw badRequest('Có dòng không còn chờ hàng, hãy nạp lại.');
        const pending = await sql<{ p: string }>`SELECT COALESCE(SUM(pending_quantity), 0)::text AS p FROM v_issue_pending_allocation WHERE stock_issue_line_id = ${line.line_id}`.execute(trx.withoutPlugins());
        const ratio = Number(line.quantity) / Number(line.main_quantity);
        const mainQty = round4(a.quantity / ratio);
        if (mainQty > Number(pending.rows[0]!.p) + 1e-9) throw badRequest(`${line.item_code}: phân bổ vượt số đang chờ.`);
        const lot = await sql<{ item_id: string; warehouse_id: string }>`SELECT item_id::text, warehouse_id::text FROM stock_receipt_line WHERE line_id = ${a.lotId}`.execute(trx.withoutPlugins());
        if (!lot.rows[0] || lot.rows[0].item_id !== line.item_id || lot.rows[0].warehouse_id !== line.warehouse_id) throw badRequest(`${line.item_code}: phiếu nhập không có mặt hàng này ở kho này.`);
        const res = await allocateFifo(trx, line.line_id, line.item_id, line.warehouse_id, mainQty, { layerId: a.lotId });
        if (res.pending > 1e-9) throw badRequest(`${line.item_code}: phiếu nhập không còn đủ, hãy nạp lại.`);
        await this.refreshIssueCost(trx, line.line_id);
        touched.add(a.voucherId);
      }
      for (const voucherId of touched) {
        await this.finishIfComplete(trx, voucherId);
        await this.postGl(trx, voucherId);
        const [v] = await this.load(trx, { ids: [voucherId] });
        await this.audit.record(auditActorOf(actor), { object: 'Chứng từ bán hàng', action: 'edit', reference: ref(v!), detail: '- Phân bổ phiếu nhập cho hàng chờ về.' }, trx);
      }
    });
  }

  /** Các dòng đã được phân bổ từ một phiếu nhập (sau khi chờ hàng). */
  async allocatedFrom(receiptNo: string, owner: string | null = null) {
    const rows = await sql<{ voucher_id: string; voucher_no: string | null; cash_no: string | null; is_paid: boolean; issue_no: string; customer: string | null; item_code: string; unit: string; qty: string; ratio: string }>`
      SELECT v.sales_voucher_id::text AS voucher_id, v.voucher_no, v.cash_no, (v.payment_status = 'PAID') AS is_paid, si.doc_no AS issue_no, v.customer_name AS customer,
             i.item_code, il.unit, a.quantity::text AS qty, CASE WHEN il.main_quantity > 0 THEN (il.quantity / il.main_quantity)::text ELSE '1' END AS ratio
      FROM stock_issue_allocation a
      JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id JOIN stock_receipt sr ON sr.stock_receipt_id = r.stock_receipt_id
      JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id AND il.is_waiting_stock
      JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id AND si.issue_type = 1
      JOIN sales_voucher v ON v.sales_voucher_id = si.sales_voucher_id JOIN item i ON i.item_id = il.item_id
      WHERE sr.doc_no = ${receiptNo} ${owner ? sql`AND v.created_by = ${owner}` : sql``} ORDER BY a.allocation_id`.execute(this.db.withoutPlugins());
    return rows.rows.map((r) => ({ voucherId: r.voucher_id, voucherNo: r.is_paid ? (r.cash_no ?? '') : (r.voucher_no ?? ''), issueNo: r.issue_no, customerName: r.customer ?? '', itemCode: r.item_code, unit: r.unit, quantity: round4(Number(r.qty) * Number(r.ratio)) }));
  }

  /** "Bỏ phân bổ": trả các dòng đã phân bổ từ phiếu nhập này về "Chờ hàng về". */
  async unallocate(receiptNo: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const rows = await sql<{ allocation_id: string; line_id: string; voucher_id: string }>`
        SELECT a.allocation_id::text, il.line_id::text, si.sales_voucher_id::text AS voucher_id
        FROM stock_issue_allocation a JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id JOIN stock_receipt sr ON sr.stock_receipt_id = r.stock_receipt_id
        JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id AND il.is_waiting_stock JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id AND si.issue_type = 1
        WHERE sr.doc_no = ${receiptNo}
          ${ownDocsOf(actor) ? sql`AND EXISTS (SELECT 1 FROM sales_voucher v WHERE v.sales_voucher_id = si.sales_voucher_id AND v.created_by = ${ownDocsOf(actor)})` : sql``}`.execute(trx.withoutPlugins());
      if (rows.rows.length === 0) return;
      await sql`DELETE FROM stock_issue_allocation WHERE allocation_id = ANY(${rows.rows.map((r) => r.allocation_id)}::bigint[])`.execute(trx);
      for (const line of new Set(rows.rows.map((r) => r.line_id))) await this.refreshIssueCost(trx, line);
      for (const voucherId of new Set(rows.rows.map((r) => r.voucher_id))) {
        // Chưa đủ hàng thì phiếu xuất trở về ngày của chứng từ bán.
        await sql`UPDATE stock_issue SET posting_date = (SELECT COALESCE(v.posting_date, (v.extra->>'postingDate')::date) FROM sales_voucher v WHERE v.sales_voucher_id = ${voucherId}),
                    doc_date = (SELECT COALESCE(v.doc_date, (v.extra->>'voucherDate')::date) FROM sales_voucher v WHERE v.sales_voucher_id = ${voucherId})
                  WHERE sales_voucher_id = ${voucherId}`.execute(trx);
        await this.postGl(trx, voucherId);
        const [v] = await this.load(trx, { ids: [voucherId] });
        await this.audit.record(auditActorOf(actor), { object: 'Chứng từ bán hàng', action: 'edit', reference: ref(v!), detail: `- Bỏ phân bổ phiếu nhập ${receiptNo}.` }, trx);
      }
    });
  }

  /** Giá vốn dòng xuất = tổng các lần trừ vào phiếu nhập. Phần chưa trừ (chờ hàng) chưa có giá vốn. */
  private async refreshIssueCost(trx: Trx, issueLineId: string) {
    await sql`
      UPDATE stock_issue_line il SET
        cost_amount = COALESCE(s.amount, 0),
        unit_cost = CASE WHEN il.quantity > 0 THEN ROUND(COALESCE(s.amount, 0) / il.quantity, 4) ELSE 0 END,
        main_unit_cost = CASE WHEN il.main_quantity > 0 THEN ROUND(COALESCE(s.amount, 0) / il.main_quantity, 4) ELSE 0 END
      FROM (SELECT ${issueLineId}::bigint AS id) k LEFT JOIN (SELECT SUM(amount) AS amount FROM stock_issue_allocation WHERE stock_issue_line_id = ${issueLineId}) s ON TRUE
      WHERE il.line_id = k.id`.execute(trx);
    await sql`UPDATE stock_issue SET total_amount = (SELECT COALESCE(SUM(cost_amount), 0) FROM stock_issue_line WHERE stock_issue_id = stock_issue.stock_issue_id)
              WHERE stock_issue_id = (SELECT stock_issue_id FROM stock_issue_line WHERE line_id = ${issueLineId})`.execute(trx);
  }

  /** Đủ hàng thì phiếu xuất lấy ngày hoàn thành: hôm nay, không trước ngày của phiếu nhập đã lấy. */
  private async finishIfComplete(trx: Trx, voucherId: string) {
    const left = await sql<{ n: string }>`SELECT COUNT(*)::text AS n FROM v_issue_pending_allocation p JOIN stock_issue si ON si.stock_issue_id = p.stock_issue_id WHERE si.sales_voucher_id = ${voucherId}`.execute(trx.withoutPlugins());
    if (Number(left.rows[0]!.n) > 0) return;
    const latest = await sql<{ d: string | null }>`
      SELECT MAX(sr.posting_date)::text AS d FROM stock_issue_allocation a JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id JOIN stock_receipt sr ON sr.stock_receipt_id = r.stock_receipt_id
      JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id WHERE si.sales_voucher_id = ${voucherId}`.execute(trx.withoutPlugins());
    const today = todayIso();
    const date = latest.rows[0]?.d && latest.rows[0].d > today ? latest.rows[0].d : today;
    await sql`UPDATE stock_issue SET posting_date = ${date}, doc_date = LEAST(doc_date, ${date}) WHERE sales_voucher_id = ${voucherId} AND (posting_date <> ${date})`.execute(trx);
  }

  /* ---------- Kiểm tra ---------- */

  private async resolve(trx: Trx, input: SalesVoucherInput) {
    if (input.customerId) {
      const c = await trx.selectFrom('accountObject').select('isCustomer').where('accountObjectId', '=', input.customerId).executeTakeFirst();
      if (!c?.isCustomer) throw badRequest('Khách hàng không còn tồn tại trong danh mục.');
    }
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.salesPersonId) throw badRequest('Chọn NV bán hàng.');
    if (!input.isPaid) {
      if (!input.paymentTerm) throw badRequest('Chọn điều khoản thanh toán.');
      if (input.creditDays === null || input.creditDays === undefined) throw badRequest('Nhập số ngày được nợ.');
      if (!input.dueDate) throw badRequest('Nhập hạn thanh toán.');
    }
    if (input.salesPersonId && !(await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', input.salesPersonId).where('isEmployee', '=', true).executeTakeFirst())) {
      throw badRequest('NV bán hàng phải là nhân viên đang có trong danh mục.');
    }
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode', 'itemType', 'mainUnit', 'inventoryAccount', 'cogsAccount']).where('itemCode', 'in', [...new Set(input.lines.map((l) => l.itemCode))]).execute();
    const itemBy = new Map(items.map((i) => [i.itemCode, i]));
    const missing = [...new Set(input.lines.map((l) => l.itemCode).filter((c) => !itemBy.has(c)))];
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const codes = [...new Set(input.lines.map((l) => l.warehouseCode).filter(Boolean))];
    const wh = codes.length ? await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', codes).execute() : [];
    const warehouseId = new Map(wh.map((w) => [w.warehouseCode, w.warehouseId]));
    const bad = codes.filter((c) => !warehouseId.has(c));
    if (bad.length) throw badRequest(`Kho không còn tồn tại: ${bad.join(', ')}.`);
    const accounts = [...new Set(input.lines.flatMap((l) => [l.debitAccount, l.revenueAccount, l.discountAccount, l.vatAccount, l.costAccount, l.inventoryAccount, l.exportTaxAccount].filter(Boolean)))];
    if (accounts.length) {
      const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts).execute()).map((a) => a.accountNo));
      const unknown = accounts.filter((a) => !found.has(a));
      if (unknown.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${unknown.join(', ')}.`);
    }
    return { itemBy, warehouseId };
  }

  private activeNumber(input: Pick<SalesVoucherInput, 'isPaid' | 'voucherNo' | 'cashNo'>) {
    return salesNumberOf(input);
  }

  private async assertNumbers(trx: Trx, input: SalesVoucherInput, exceptId: string | null) {
    const no = this.activeNumber(input);
    if (!no) throw badRequest(input.isPaid ? 'Nhập số phiếu thu.' : 'Nhập số chứng từ.');
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    const dup = await trx
      .selectFrom('salesVoucher')
      .select('salesVoucherId')
      .where((eb) => eb.or([eb(sql`lower(coalesce(nullif(voucher_no,''), cash_no))`, '=', no.toLocaleLowerCase('vi')), eb(sql`lower(cash_no)`, '=', no.toLocaleLowerCase('vi'))]))
      .$if(!!exceptId, (q) => q.where('salesVoucherId', '<>', exceptId!))
      .executeTakeFirst();
    if (dup) throw conflict(`Số chứng từ "${no}" đã tồn tại.`);
    if (!input.isIssueStock) return;
    if (!input.issueNo) throw badRequest('Nhập số phiếu xuất.');
    if (input.issuePostingDate < input.issueDate) throw badRequest('Phiếu xuất: ngày hạch toán không được trước ngày chứng từ.');
    const dupIssue = await trx.selectFrom('stockIssue').select('stockIssueId').where(sql<boolean>`lower(doc_no) = ${input.issueNo.toLocaleLowerCase('vi')}`).where((eb) => (exceptId ? eb.or([eb('salesVoucherId', 'is', null), eb('salesVoucherId', '<>', exceptId)]) : eb.val(true))).executeTakeFirst();
    if (dupIssue) throw conflict(`Số phiếu xuất "${input.issueNo}" đã tồn tại.`);
  }

  private async assertEditable(trx: Trx, voucherId: string) {
    const returned = await sql`SELECT 1 FROM sales_return_line WHERE sales_voucher_line_id IN (SELECT line_id FROM sales_voucher_line WHERE sales_voucher_id = ${voucherId}) LIMIT 1`.execute(trx);
    if (returned.rows.length) throw conflict('Chứng từ này đã có hàng bán bị trả lại, không sửa hoặc xóa được.');
    const settled = await sql`SELECT 1 FROM cash_voucher_line WHERE settle_sales_voucher_id = ${voucherId} LIMIT 1`.execute(trx);
    if (settled.rows.length) throw conflict('Chứng từ này đã có phiếu thu trừ công nợ, không sửa hoặc xóa được. Xóa phiếu thu trước.');
    // Giao xong trong ngày vẫn sửa được; qua ngày thì khóa (quy định tổ bán 17/12/2026).
    const { today, days } = await deliveryDays(trx, [voucherId]);
    const locked = voucherLockReason(days.get(voucherId), today);
    if (locked) throw conflict(locked);
  }

  /* ---------- Ghi ---------- */

  /** Tổ bán không lập chứng từ từ đơn đặt hàng của người khác. */
  private async assertOwnOrderLines(trx: Trx, input: SalesVoucherInput, owner: string | null) {
    const ids = input.lines.map((l) => l.salesOrderLineId).filter((v): v is string => !!v);
    if (!owner || ids.length === 0) return;
    const other = await trx.selectFrom('salesOrderLine as l').innerJoin('salesOrder as o', 'o.salesOrderId', 'l.salesOrderId').select('o.orderNo')
      .where('l.lineId', '=', anyId(ids)).where((eb) => eb.or([eb('o.createdBy', 'is', null), eb('o.createdBy', '<>', owner)])).executeTakeFirst();
    if (other) throw badRequest(`Đơn đặt hàng ${other.orderNo} do người khác lập.`);
  }

  private async write(trx: Trx, input: SalesVoucherInput, actor: Actor, voucherId: string | null): Promise<string> {
    const { itemBy, warehouseId } = await this.resolve(trx, input);
    if (input.customerId) await assertOwnCustomer(trx, actor, input.customerId);
    await this.assertNumbers(trx, input, voucherId);
    await this.assertOwnOrderLines(trx, input, ownDocsOf(actor));
    const previous = voucherId ? (await this.load(trx, { ids: [voucherId] }))[0] : undefined;
    const lines = input.lines.map((l) => {
      const item = itemBy.get(l.itemCode)!;
      const noLot = !input.isIssueStock || l.waiting;
      const computed = computeSalesLine((noLot ? { ...l, lotId: null, receiptNo: '', unitCost: 0, lotNo: '', expiryDate: null } : l) as SalesVoucherLine);
      return { line: { ...computed, itemId: item.itemId }, item };
    });
    const totals = computeSalesTotals(lines.map((l) => l.line));
    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const paid = input.isPaid;
    const type = !paid ? 'DEBIT' : input.paymentMethod === 'cash' ? 'CASH_RECEIPT' : 'BANK_RECEIPT';

    let invoiceId: string | null = null;
    if (voucherId) invoiceId = (await trx.selectFrom('salesVoucher').select('invoiceId').where('salesVoucherId', '=', voucherId).executeTakeFirst())?.invoiceId ?? null;
    const hasInvoice = input.withInvoice && !!input.invoiceNo;
    if (hasInvoice) {
      const iv = {
        direction: 'S', invoiceForm: input.invoiceForm || null, invoiceSeries: input.invoiceSeries || null, invoiceNo: input.invoiceNo, invoiceDate: input.invoiceDate,
        accountObjectId: input.customerId || null, partyName: input.buyerName || input.customerName || null, taxCode: input.taxCode || null, address: input.address || null,
        paymentMethodText: input.paymentText || null, bankAccountNo: input.bankAccount || null, status: 1,
        totalAmount: vnd(totals.goodsAmount), totalDiscount: vnd(totals.discountAmount), totalVat: vnd(totals.vatAmount), totalPayment: vnd(totals.payableAmount),
      };
      const dup = await trx.selectFrom('invoice').select('invoiceId').where('direction', '=', 'S').where('invoiceNo', '=', input.invoiceNo).where(sql<boolean>`coalesce(invoice_form,'') = ${input.invoiceForm}`).where(sql<boolean>`coalesce(invoice_series,'') = ${input.invoiceSeries}`).$if(!!invoiceId, (q) => q.where('invoiceId', '<>', invoiceId!)).executeTakeFirst();
      if (dup) throw conflict(`Hóa đơn ${input.invoiceSeries} ${input.invoiceNo} đã được lập.`);
      if (invoiceId) await trx.updateTable('invoice').set({ ...iv, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('invoiceId', '=', invoiceId).execute();
      else invoiceId = (await trx.insertInto('invoice').values({ ...iv, createdBy: actor.user.id }).returning('invoiceId').executeTakeFirstOrThrow()).invoiceId;
    }
    const fund = paid ? await defaultFund(trx, input.paymentMethod === 'cash' ? 'CASH' : 'BANK', 'in') : null;
    const extra: Record<string, unknown> = { postingDate: input.postingDate, voucherDate: input.voucherDate };
    for (const k of EXTRA_KEYS) extra[k] = input[k];
    if (!hasInvoice) Object.assign(extra, { invoiceForm: input.invoiceForm, invoiceSeries: input.invoiceSeries, invoiceNo: input.invoiceNo, invoiceDate: input.invoiceDate, bankAccount: input.bankAccount });

    const values = {
      businessType: input.type,
      paymentStatus: paid ? 'PAID' : 'UNPAID',
      paymentMethod: paid ? (input.paymentMethod === 'cash' ? 'CASH' : 'BANK') : null,
      fundId: fund?.fundId ?? null,
      isIssueStock: input.isIssueStock,
      isWithInvoice: input.withInvoice,
      isInvoiced: input.withInvoice ? !!hasInvoice : input.isInvoiced,
      invoiceId: hasInvoice ? invoiceId : null,
      accountObjectId: input.customerId || null,
      customerName: input.customerName || null,
      taxCode: input.taxCode || null,
      contactName: input.contactName || null,
      address: input.address || null,
      employeeId: input.salesPersonId,
      paymentTerm: paid ? null : input.paymentTerm,
      dueDays: paid ? null : input.creditDays,
      dueDate: paid ? null : input.dueDate,
      currencyCode: input.currencyCode,
      exchangeRate: rate,
      totalAmountOc: totals.goodsAmount,
      totalAmount: vnd(totals.goodsAmount),
      totalDiscountOc: totals.discountAmount,
      totalDiscount: vnd(totals.discountAmount),
      totalVatOc: totals.vatAmount,
      totalVat: vnd(totals.vatAmount),
      totalPaymentOc: totals.payableAmount,
      totalPayment: vnd(totals.payableAmount),
      docType: type,
      docNo: this.activeNumber(input),
      postingDate: input.postingDate,
      docDate: input.voucherDate,
      personName: input.payer || null,
      description: input.description || null,
      referenceNote: input.referenceNote || null,
      voucherNo: input.voucherNo || null,
      cashNo: input.cashNo || null,
      extra: JSON.stringify(extra),
      isPosted: true,
      postedAt: new Date(),
    };
    let id = voucherId;
    if (voucherId) {
      await trx.updateTable('salesVoucher').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date(), rowVersion: sql<number>`row_version + 1` }).where('salesVoucherId', '=', voucherId).execute();
      await trx.deleteFrom('stockIssue').where('salesVoucherId', '=', voucherId).execute();
      await trx.deleteFrom('salesVoucherLine').where('salesVoucherId', '=', voucherId).execute();
    } else {
      id = (await trx.insertInto('salesVoucher').values({ ...values, createdBy: actor.user.id }).returning('salesVoucherId').executeTakeFirstOrThrow()).salesVoucherId;
    }

    // Dòng hàng + dòng xuất kho + trừ lô.
    const svLineIds: string[] = [];
    let order = 0;
    for (const { line: l } of lines) {
      const orderLine = l.salesOrderLineId ? await trx.selectFrom('salesOrderLine').select('salesOrderId').where('lineId', '=', l.salesOrderLineId).executeTakeFirst() : null;
      const lineExtra: Record<string, unknown> = {};
      for (const k of LINE_EXTRA_KEYS) lineExtra[k] = (l as unknown as Record<string, unknown>)[k];
      const row = await trx
        .insertInto('salesVoucherLine')
        .values({
          salesVoucherId: id!,
          sortOrder: ++order,
          itemId: l.itemId,
          itemName: l.itemName,
          specCode: l.specCode || null,
          warehouseId: l.warehouseCode ? warehouseId.get(l.warehouseCode)! : null,
          isPromotion: l.isPromotion,
          unit: l.unit,
          quantity: l.quantity,
          unitPriceAfterTaxOc: l.unitPriceAfterTax,
          unitPriceOc: l.unitPrice,
          amountOc: l.amount,
          amount: vnd(l.amount),
          discountRate: l.discountRate,
          discountAmountOc: l.discountAmount,
          discountAmount: vnd(l.discountAmount),
          debitAccount: l.debitAccount || null,
          revenueAccount: l.revenueAccount || null,
          discountAccount: l.discountAccount || null,
          vatDescription: l.vatDescription || null,
          vatRate: l.vatRate,
          vatAmountOc: l.vatAmount,
          vatAmount: vnd(l.vatAmount),
          vatAccount: l.vatAccount || null,
          vatOffsetDocNo: l.vatOffsetDocNo || null,
          department: l.department || null,
          project: l.project || null,
          salesOrderId: orderLine?.salesOrderId ?? null,
          salesOrderLineId: l.salesOrderLineId,
          salesContractNo: l.salesContract || null,
          costObject: l.costObject || null,
          statCode: l.statCode || null,
          extra: JSON.stringify(lineExtra),
        })
        .returning('lineId')
        .executeTakeFirstOrThrow();
      svLineIds.push(row.lineId);
    }

    if (input.isIssueStock) {
      const stockLines = lines.map((x, index) => ({ ...x, svLineId: svLineIds[index]! })).filter((x) => x.item.itemType !== 4);
      if (stockLines.length) {
        for (const x of stockLines) if (!x.line.warehouseCode) throw badRequest(`${x.line.itemCode}: chọn kho xuất.`);
        const info = await unitInfo(trx, stockLines.map((x) => x.line.itemId));
        const issue = await trx
          .insertInto('stockIssue')
          .values({
            issueType: 1,
            docNo: input.issueNo,
            postingDate: input.issuePostingDate,
            docDate: input.issueDate,
            accountObjectId: input.customerId || null,
            objectName: input.customerName || null,
            receiverName: input.receiver || null,
            address: input.address || null,
            description: input.issueReason || input.description || null,
            employeeId: input.salesPersonId,
            referenceNote: input.referenceNote || null,
            deliveryAddress: input.deliveryPlace || null,
            salesVoucherId: id!,
            isPosted: true,
            postedAt: new Date(),
            createdBy: actor.user.id,
          })
          .returning('stockIssueId')
          .executeTakeFirstOrThrow();
        let n = 0;
        for (const x of stockLines) {
          const l = x.line;
          const u = info(l.itemId, l.unit);
          const mainQty = toMain(l.quantity, u);
          const il = await trx
            .insertInto('stockIssueLine')
            .values({
              stockIssueId: issue.stockIssueId,
              sortOrder: ++n,
              salesVoucherLineId: x.svLineId,
              itemId: l.itemId,
              itemName: l.itemName,
              warehouseId: warehouseId.get(l.warehouseCode)!,
              debitAccount: l.costAccount || x.item.cogsAccount || '632',
              creditAccount: l.inventoryAccount || x.item.inventoryAccount || '156',
              specCode: l.specCode || null,
              unit: l.unit,
              quantity: l.quantity,
              mainUnit: u.mainUnit,
              conversionRate: u.rate,
              conversionOperator: u.operator,
              mainQuantity: mainQty,
              isWaitingStock: l.waiting,
              saleUnitPrice: l.unitPrice,
              saleAmount: vnd(l.amount),
              salesOrderId: null,
              statCode: l.statCode || null,
              department: l.department || null,
            })
            .returning('lineId')
            .executeTakeFirstOrThrow();
          if (l.waiting || !l.lotId) {
            if (!l.waiting) throw badRequest(`${l.itemCode}: chọn phiếu nhập để xuất, hoặc tích "Chờ hàng về".`);
            continue;
          }
          const lot = await sql<{ item_id: string; warehouse_id: string; posting_date: string; doc_no: string; lot_no: string | null }>`
            SELECT r.item_id::text, r.warehouse_id::text, sr.posting_date::text, sr.doc_no, r.lot_no FROM stock_receipt_line r JOIN stock_receipt sr ON sr.stock_receipt_id = r.stock_receipt_id WHERE r.line_id = ${l.lotId}`.execute(trx.withoutPlugins());
          const found = lot.rows[0];
          if (!found || found.item_id !== l.itemId || found.warehouse_id !== warehouseId.get(l.warehouseCode)) throw badRequest(`${l.itemCode}: phiếu nhập đã chọn không có mặt hàng này ở kho này, hãy chọn lại.`);
          // Dòng từng "Chờ hàng về" được lấy phiếu nhập có ngày sau ngày xuất.
          const mayBeLater = previous?.lines.some((p) => p.itemId === l.itemId && (p.waiting || p.lotId === l.lotId)) ?? false;
          if (found.posting_date > input.issuePostingDate && !mayBeLater) throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} có ngày sau ngày xuất.`);
          const res = await allocateFifo(trx, il.lineId, l.itemId, warehouseId.get(l.warehouseCode)!, mainQty, { layerId: l.lotId });
          if (res.pending > 1e-9) {
            const avail = round4(mainQty - res.pending);
            throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} chỉ còn ${avail}. Thêm dòng chọn phiếu nhập khác, hoặc tích "Chờ hàng về" cho phần thiếu.`);
          }
          await this.refreshIssueCost(trx, il.lineId);
        }
        // Sửa tay cho đủ hàng cũng là hoàn thành đơn; ngày người dùng tự đổi thì giữ.
        if (previous && !isSalesIssued(previous) && isSalesIssued({ isIssueStock: true, lines: input.lines as unknown as SalesVoucherLine[] }) && input.issueDate === previous.issueDate && input.issuePostingDate === previous.issuePostingDate) {
          await this.finishIfComplete(trx, id!);
        }
      }
    }

    await rememberPrices(trx, 'SALE', this.activeNumber(input), input.customerId, actor.user.id, lines.map(({ line, item }) => ({ itemId: line.itemId, unit: line.unit, mainUnit: item.mainUnit, unitPrice: line.unitPrice, isPromotion: line.isPromotion })));
    await this.postGl(trx, id!);
    return id!;
  }

  /** Bút toán từ chứng từ đã lưu: doanh thu, chiết khấu, thuế, giá vốn (khi đã trừ lô). */
  private async postGl(trx: Trx, voucherId: string) {
    const [v] = await this.load(trx, { ids: [voucherId] });
    if (!v) return;
    const fund = v.isPaid ? await defaultFund(trx, v.paymentMethod === 'cash' ? 'CASH' : 'BANK', 'in') : null;
    const rate = v.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const entries: GlEntry[] = [];
    const debitFund = (account: string): Pick<GlEntry, 'debitFundId'> => (fund && account === fund.accountNo ? { debitFundId: fund.fundId } : {});
    // Giá vốn ghi sổ chưa thuế: bỏ phần thuế của đúng lô đã trừ.
    const allocations = await issueVat(trx, { salesVoucherId: voucherId });
    const shareOfLot = new Map(allocations.map((a) => [a.lotId, a.cost ? a.vat / a.cost : 0]));
    for (const l of v.lines) {
      const base = { refLineId: l.id.split('.')[0], accountObjectId: v.customerId || null, employeeId: v.salesPersonId, itemId: l.itemId, description: v.description || l.itemName, department: l.department, project: l.project, costObject: l.costObject };
      const debit = l.debitAccount || (v.isPaid ? (fund?.accountNo ?? '1111') : '131');
      if (l.amount > 0 && l.revenueAccount) entries.push({ ...base, debitAccount: debit, creditAccount: l.revenueAccount, amountOc: l.amount, amount: vnd(l.amount), ...debitFund(debit) });
      if (l.discountAmount > 0 && l.discountAccount) entries.push({ ...base, debitAccount: l.discountAccount, creditAccount: debit, amountOc: l.discountAmount, amount: vnd(l.discountAmount), ...{ creditFundId: fund && debit === fund.accountNo ? fund.fundId : null } });
      if (l.vatAmount > 0) entries.push({ ...base, debitAccount: debit, creditAccount: l.vatAccount || '33311', amountOc: l.vatAmount, amount: vnd(l.vatAmount), ...debitFund(debit) });
      if (v.isIssueStock && l.costAmount > 0 && l.costAccount && l.inventoryAccount) {
        const cost = l.costAmount - vatIn(l.costAmount, shareOfLot.get(l.lotId ?? '') ?? 0);
        entries.push({ ...base, debitAccount: l.costAccount, creditAccount: l.inventoryAccount, amountOc: cost, amount: cost });
      }
    }
    await replaceGl(trx, { refType: 'SALES_VOUCHER', refId: voucherId, postingDate: v.postingDate, docDate: v.voucherDate, docNo: salesNumberOf(v), currencyCode: v.currencyCode }, entries);
  }

  async create(input: SalesVoucherInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const idValue = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Chứng từ bán hàng', action: 'add', reference: ref(input) }, trx);
      return (await this.load(trx, { ids: [idValue] }))[0]!;
    });
  }

  async update(idValue: string, input: SalesVoucherInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(idValue) ? await this.load(trx, { ids: [idValue], owner: ownDocsOf(actor) }) : [];
      if (!before) throw notFound('Không tìm thấy chứng từ bán hàng.');
      await this.assertEditable(trx, idValue);
      await this.write(trx, input, actor, idValue);
      const [after] = await this.load(trx, { ids: [idValue] });
      const labels: Record<string, string> = { voucherNo: 'Số chứng từ', cashNo: 'Số phiếu thu', postingDate: 'Ngày hạch toán', customerName: 'Khách hàng', description: 'Diễn giải', isPaid: 'Thu tiền ngay', issueNo: 'Số phiếu xuất' };
      const diff = Object.keys(labels).filter((k) => String((before as Record<string, unknown>)[k] ?? '') !== String((after as Record<string, unknown>)[k] ?? '')).map((k) => `- ${labels[k]}: ${(before as Record<string, unknown>)[k]} → ${(after as Record<string, unknown>)[k]}`);
      if (JSON.stringify(before.lines.map(({ id: _i, ...l }) => l)) !== JSON.stringify(after!.lines.map(({ id: _i, ...l }) => l))) diff.push('- Đã sửa các dòng hàng.');
      await this.audit.record(auditActorOf(actor), { object: 'Chứng từ bán hàng', action: 'edit', reference: ref(input), detail: diff.join('\n') || undefined }, trx);
      return after!;
    });
  }

  async remove(idValue: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [voucher] = /^\d+$/.test(idValue) ? await this.load(trx, { ids: [idValue], owner: ownDocsOf(actor) }) : [];
      if (!voucher) throw notFound('Không tìm thấy chứng từ bán hàng.');
      await this.assertEditable(trx, idValue);
      await trx.deleteFrom('generalLedger').where('refType', '=', 'SALES_VOUCHER').where('refId', '=', idValue).execute();
      await trx.deleteFrom('stockIssue').where('salesVoucherId', '=', idValue).execute();
      await trx.deleteFrom('salesVoucher').where('salesVoucherId', '=', idValue).execute();
      if (voucher.invoiceNo) await sql`DELETE FROM invoice WHERE direction = 'S' AND invoice_no = ${voucher.invoiceNo} AND invoice_id NOT IN (SELECT invoice_id FROM sales_voucher WHERE invoice_id IS NOT NULL)`.execute(trx);
      await this.audit.record(auditActorOf(actor), { object: 'Chứng từ bán hàng', action: 'delete', reference: ref(voucher) }, trx);
    });
  }
}

/** Dòng chỉ một phần: giữ nguyên số tiền của dòng gốc (không tính lại). */
function computeKeep(line: SalesVoucherLine): SalesVoucherLine {
  return line;
}
