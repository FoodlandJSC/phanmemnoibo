import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { allocateShipping, computeVoucherTotals, isPurchaseCostVoucher, landedValue, purchaseCostTotal, PURCHASE_COST_ACCOUNT, type PurchaseVoucherLine } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { defaultFund } from '../inventory/funds';
import { replaceGl, type GlEntry } from '../inventory/gl';
import { assertReceiptNotUsed, deleteReceipts, insertReceipt } from '../inventory/stock';
import { anyId, firstBy, groupBy } from '@/common/group';

type Trx = Transaction<DB>;
type Conn = Db | Trx;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const optDate = isoDate.nullable().default(null);
const str = (max = 255) => z.string().trim().max(max).default('');
const money = z.number().min(0).max(1e15).default(0);

const lineSchema = z.object({
  id: z.string().optional(),
  itemId: z.string().default(''),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: str(500),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.').max(50),
  warehouseCode: str(50),
  debitAccount: z.string().trim().min(1, 'Chọn TK Nợ cho từng dòng.').max(20),
  creditAccount: z.string().trim().min(1, 'Chọn TK Có cho từng dòng.').max(20),
  quantity: z.number().min(0).max(1e12),
  unitPriceAfterTax: money,
  unitPrice: money,
  amount: money,
  discountRate: z.number().min(0).max(100).default(0),
  discountAmount: money,
  vatRate: z.number().min(0).max(100).default(0),
  vatAmount: money,
  shippingAmount: money,
  costAmount: money,
  stockValue: money,
  lotNo: str(100),
  expiryDate: optDate,
  purchaseOrderLineId: z.string().regex(/^\d+$/).nullable().default(null),
  purchaseOrderNo: str(50),
  vatDescription: str(500),
  reducedVatAmount: money,
  vatAccount: str(20),
  purchaseGroup: str(10),
  expenseItem: str(50),
  department: str(50),
  costObject: str(50),
  project: str(50),
  salesOrder: str(50),
  purchaseContract: str(50),
  salesContract: str(50),
  loanNo: str(50),
  statCode: str(50),
});

export const purchaseVoucherSchema = z.object({
  type: z.enum(['stock', 'direct']),
  isPaid: z.boolean(),
  paymentMethod: z.enum(['cash', 'transfer']).default('cash'),
  invoiceMode: z.enum(['attached', 'none']).default('none'),
  voucherNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  postingDate: isoDate,
  voucherDate: isoDate,
  supplierId: z.string().regex(/^\d+$/, 'Chọn nhà cung cấp.'),
  supplierName: str(),
  supplierAddress: str(500),
  supplierTaxCode: str(20),
  deliverer: str(),
  description: str(500),
  buyerId: z.string().regex(/^\d+$/).nullable().default(null),
  attached: str(100),
  cashNo: str(50),
  cashPostingDate: isoDate.or(z.literal('')).default(''),
  cashDate: isoDate.or(z.literal('')).default(''),
  receiver: str(),
  payReason: str(500),
  invoiceForm: str(20),
  invoiceSeries: str(20),
  invoiceNo: str(20),
  invoiceDate: optDate,
  paymentTerm: z.string().trim().max(50).nullable().default(null),
  creditDays: z.number().int().min(0).max(3650).nullable().default(null),
  dueDate: optDate,
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  exchangeRate: z.number().gt(0).default(1),
  shippingFee: money,
  shippingPayee: z.enum(['supplier', 'carrier']).default('carrier'),
  costLinks: z.array(z.object({ costVoucherId: z.string().regex(/^\d+$/), amount: z.number() })).default([]),
  costBasis: z.enum(['value', 'quantity']).default('value'),
  lines: z.array(lineSchema).min(1, 'Nhập ít nhất một dòng hàng.'),
});
export type PurchaseVoucherInput = z.infer<typeof purchaseVoucherSchema>;

export interface ListParams {
  from: string;
  to: string;
}

const METHOD_TO_DB = { cash: 'CASH', transfer: 'TRANSFER' } as const;
const RECEIPT = { stock: 1, direct: 2 } as const;
const ref = (v: { voucherNo: string }) => `Số: ${v.voucherNo}`;

@Injectable()
export class PurchaseVouchersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /* ---------- Đọc ---------- */

  private async load(db: Conn, where: { ids?: string[]; from?: string; to?: string }): Promise<ReturnType<typeof this.shape>[]> {
    let q = db
      .selectFrom('purchaseVoucher as v')
      .leftJoin('accountObject as s', 's.accountObjectId', 'v.accountObjectId')
      .leftJoin('invoice as inv', 'inv.invoiceId', 'v.purchaseInvoiceId')
      .selectAll('v')
      .select(['s.objectCode as supplierCode', 'inv.invoiceForm', 'inv.invoiceSeries', 'inv.invoiceNo', 'inv.invoiceDate']);
    if (where.ids) q = q.where('v.purchaseVoucherId', 'in', where.ids);
    if (where.from) q = q.where('v.voucherPostingDate', '>=', where.from);
    if (where.to) q = q.where('v.voucherPostingDate', '<=', where.to);
    const vouchers = await q.orderBy('v.voucherPostingDate', 'desc').orderBy('v.voucherNo', 'desc').execute();
    if (vouchers.length === 0) return [];
    const ids = vouchers.map((v) => v.purchaseVoucherId);
    const lines = await db
      .selectFrom('purchaseVoucherLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .leftJoin('purchaseOrder as po', 'po.purchaseOrderId', 'l.purchaseOrderId')
      .selectAll('l')
      .select(['i.itemCode', 'po.orderNo as poNo'])
      .where('l.purchaseVoucherId', '=', anyId(ids))
      .orderBy('l.sortOrder')
      .execute();
    const receiptLines = await db
      .selectFrom('stockReceiptLine as r')
      .innerJoin('warehouse as w', 'w.warehouseId', 'r.warehouseId')
      .select(['r.purchaseVoucherLineId', 'w.warehouseCode', 'r.lotNo', 'r.expiryDate'])
      .where('r.purchaseVoucherLineId', '=', anyId(lines.map((l) => l.lineId)))
      .execute();
    const links = await db.selectFrom('purchaseCostLink').selectAll().where('purchaseVoucherId', '=', anyId(ids)).execute();
    const linesOf = groupBy(lines, (l) => l.purchaseVoucherId);
    const linksOf = groupBy(links, (l) => l.purchaseVoucherId);
    const receiptOf = firstBy(receiptLines, (r) => r.purchaseVoucherLineId);
    return vouchers.map((v) => this.shape(v, linesOf.get(v.purchaseVoucherId) ?? [], receiptOf, linksOf.get(v.purchaseVoucherId) ?? []));
  }

  private shape(
    v: any,
    lines: any[],
    receiptOf: Map<string | null, { warehouseCode: string; lotNo: string | null; expiryDate: string | null }>,
    links: { costVoucherId: string; allocatedAmount: number; allocationMethod: number }[],
  ) {
    const extra = (v.extra ?? {}) as Record<string, string>;
    const paid = v.paymentStatus === 'PAID';
    return {
      id: v.purchaseVoucherId as string,
      type: v.businessType === 1 ? 'stock' : 'direct',
      isPaid: paid,
      paymentMethod: v.paymentMethod === 'CASH' || !paid ? 'cash' : 'transfer',
      invoiceMode: v.invoiceReceiptType === 3 ? 'none' : 'attached',
      voucherNo: v.voucherNo ?? '',
      postingDate: v.voucherPostingDate,
      voucherDate: v.voucherDate,
      supplierId: v.accountObjectId ?? '',
      supplierCode: v.supplierCode ?? '',
      supplierName: v.vendorName ?? '',
      supplierAddress: v.address ?? '',
      supplierTaxCode: v.taxCode ?? '',
      deliverer: v.delivererName ?? '',
      description: v.description ?? '',
      buyerId: v.employeeId,
      attached: extra.attached ?? '',
      cashNo: paid ? (v.docNo ?? '') : '',
      cashPostingDate: paid ? (v.postingDate ?? '') : '',
      cashDate: paid ? (v.docDate ?? '') : '',
      receiver: v.personName ?? '',
      payReason: paid ? (extra.payReason ?? '') : '',
      invoiceForm: v.invoiceForm ?? extra.invoiceForm ?? '',
      invoiceSeries: v.invoiceSeries ?? extra.invoiceSeries ?? '',
      invoiceNo: v.invoiceNo ?? extra.invoiceNo ?? '',
      invoiceDate: v.invoiceDate ?? extra.invoiceDate ?? null,
      paymentTerm: v.paymentTerm,
      creditDays: v.dueDays,
      dueDate: v.dueDate,
      currencyCode: v.currencyCode,
      exchangeRate: v.exchangeRate,
      shippingFee: v.shippingFee,
      shippingPayee: v.shippingPayee,
      costLinks: links.map((l) => ({ costVoucherId: l.costVoucherId, amount: l.allocatedAmount })),
      costBasis: links[0]?.allocationMethod === 2 ? 'quantity' : 'value',
      lines: lines.map((l): PurchaseVoucherLine => {
        const e = (l.extra ?? {}) as Record<string, string>;
        const r = receiptOf.get(l.lineId);
        return {
          id: l.lineId,
          itemId: l.itemId,
          itemCode: l.itemCode,
          itemName: l.itemName,
          unit: l.unit,
          warehouseCode: r?.warehouseCode ?? '',
          debitAccount: l.debitAccount,
          creditAccount: l.creditAccount,
          quantity: l.quantity,
          unitPriceAfterTax: l.unitPriceAfterTaxOc,
          unitPrice: l.unitPriceOc,
          amount: l.amountOc,
          discountRate: l.discountRate,
          discountAmount: l.discountAmountOc,
          vatRate: l.vatRate ?? 0,
          vatAmount: l.vatAmountOc,
          shippingAmount: l.shippingAmount,
          costAmount: l.purchaseCostAmount,
          stockValue: l.valueAmount,
          lotNo: r?.lotNo ?? '',
          expiryDate: r?.expiryDate ?? null,
          purchaseOrderLineId: l.purchaseOrderLineId,
          purchaseOrderNo: l.poNo ?? '',
          vatDescription: l.vatDescription ?? '',
          reducedVatAmount: l.vatReducedAmount,
          vatAccount: l.vatAccount ?? '',
          purchaseGroup: e.purchaseGroup ?? '',
          expenseItem: l.expenseItem ?? '',
          department: l.department ?? '',
          costObject: l.costObject ?? '',
          project: l.project ?? '',
          salesOrder: e.salesOrder ?? '',
          purchaseContract: l.purchaseContractNo ?? '',
          salesContract: l.salesContractNo ?? '',
          loanNo: l.loanAgreementNo ?? '',
          statCode: l.statCode ?? '',
        };
      }),
    };
  }

  list(params: ListParams) {
    return this.load(this.db, { from: params.from, to: params.to });
  }

  async get(id: string) {
    const [voucher] = /^\d+$/.test(id) ? await this.load(this.db, { ids: [id] }) : [];
    if (!voucher) throw notFound('Không tìm thấy chứng từ mua hàng.');
    return voucher;
  }

  async nextNumbers() {
    const voucherNo = await nextNumber(this.db, 'NK', 6, 21000, [
      { table: 'purchase_voucher', column: 'voucher_no' },
      { table: 'stock_receipt', column: 'doc_no' },
    ]);
    const cashNo = await nextNumber(this.db, 'PC', 5, 3896, [
      { table: 'purchase_voucher', column: 'doc_no' },
      { table: 'cash_voucher', column: 'doc_no' },
      { table: 'sales_return', column: 'doc_no' },
    ]);
    return { voucherNo, cashNo };
  }

  /** Chứng từ chi phí mua hàng (mua không qua kho, dòng TK 1562) cho hộp "Chọn chứng từ chi phí" và tab Chi phí. */
  async costVouchers(params: { from?: string; to?: string; supplierId?: string; ids?: string[]; exceptVoucherId?: string }) {
    const all = await this.load(this.db, params.ids?.length ? { ids: params.ids } : { from: params.from, to: params.to });
    const costs = all.filter((v) => isPurchaseCostVoucher(v as never) && (!params.supplierId || v.supplierId === params.supplierId));
    if (costs.length === 0) return [];
    const used = await sql<{ cost_voucher_id: string; total: string }>`
      SELECT cost_voucher_id::text, SUM(allocated_amount)::text AS total FROM purchase_cost_link
      WHERE cost_voucher_id = ANY(${costs.map((c) => c.id)}::bigint[]) AND purchase_voucher_id <> ${params.exceptVoucherId && /^\d+$/.test(params.exceptVoucherId) ? params.exceptVoucherId : '0'}
      GROUP BY cost_voucher_id`.execute(this.db.withoutPlugins());
    const allocated = new Map(used.rows.map((r) => [r.cost_voucher_id, Number(r.total)]));
    return costs.map((v) => ({
      id: v.id,
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      voucherNo: v.voucherNo,
      invoiceNo: v.invoiceNo,
      invoiceDate: v.invoiceDate,
      description: v.description,
      supplierId: v.supplierId,
      supplierName: v.supplierName,
      total: purchaseCostTotal(v as never),
      allocated: allocated.get(v.id) ?? 0,
    }));
  }

  /* ---------- Kiểm tra ---------- */

  private async resolve(trx: Trx, input: PurchaseVoucherInput) {
    const supplier = await trx.selectFrom('accountObject').select(['accountObjectId', 'isVendor']).where('accountObjectId', '=', input.supplierId).executeTakeFirst();
    if (!supplier?.isVendor) throw badRequest('Nhà cung cấp không còn tồn tại trong danh mục.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.buyerId) throw badRequest('Chọn NV mua hàng.');
    if (input.type === 'stock' && !input.deliverer.trim()) throw badRequest('Nhập người giao hàng.');
    if (!input.isPaid) {
      if (!input.paymentTerm) throw badRequest('Chọn điều khoản thanh toán.');
      if (input.creditDays === null) throw badRequest('Nhập số ngày được nợ.');
      if (!input.dueDate) throw badRequest('Nhập hạn thanh toán.');
    }
    if (input.buyerId && !(await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', input.buyerId).where('isEmployee', '=', true).executeTakeFirst())) {
      throw badRequest('NV mua hàng phải là nhân viên đang có trong danh mục.');
    }
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode']).where('itemCode', 'in', [...new Set(input.lines.map((l) => l.itemCode))]).execute();
    const itemId = new Map(items.map((i) => [i.itemCode, i.itemId]));
    const missing = [...new Set(input.lines.map((l) => l.itemCode).filter((c) => !itemId.has(c)))];
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const codes = [...new Set(input.lines.map((l) => l.warehouseCode).filter(Boolean))];
    const warehouses = codes.length ? await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', codes).execute() : [];
    const warehouseId = new Map(warehouses.map((w) => [w.warehouseCode, w.warehouseId]));
    const bad = codes.filter((c) => !warehouseId.has(c));
    if (bad.length) throw badRequest(`Kho không còn tồn tại: ${bad.join(', ')}.`);
    if (input.type === 'stock' && input.lines.some((l) => !l.warehouseCode)) throw badRequest('Mua hàng nhập kho thì mọi dòng phải chọn kho.');
    const accounts = [...new Set(input.lines.flatMap((l) => [l.debitAccount, l.creditAccount, l.vatAccount].filter(Boolean)))];
    const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts).execute()).map((a) => a.accountNo));
    const unknown = accounts.filter((a) => !found.has(a));
    if (unknown.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${unknown.join(', ')}.`);
    if (input.isPaid && (!input.cashNo || !input.cashPostingDate || !input.cashDate)) throw badRequest('Thanh toán ngay thì nhập đủ số, ngày hạch toán, ngày của phiếu chi.');
    if (input.isPaid && input.cashPostingDate < input.cashDate) throw badRequest('Ngày hạch toán phải sau hoặc bằng ngày chứng từ của phiếu chi.');
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán phải sau hoặc bằng ngày chứng từ.');
    return { itemId, warehouseId };
  }

  private async assertNumbers(trx: Trx, input: PurchaseVoucherInput, exceptId: string | null) {
    const no = input.voucherNo.toLocaleLowerCase('vi');
    const dup =
      (await trx.selectFrom('purchaseVoucher').select('purchaseVoucherId').where(sql<boolean>`lower(voucher_no) = ${no}`).$if(!!exceptId, (q) => q.where('purchaseVoucherId', '<>', exceptId!)).executeTakeFirst()) ??
      (await trx.selectFrom('stockReceipt').select('stockReceiptId').where(sql<boolean>`lower(doc_no) = ${no}`).where((eb) => (exceptId ? eb.or([eb('purchaseVoucherId', 'is', null), eb('purchaseVoucherId', '<>', exceptId)]) : eb.val(true))).executeTakeFirst());
    if (dup) throw conflict(`Số chứng từ "${input.voucherNo}" đã tồn tại.`);
    if (input.isPaid) {
      const type = input.paymentMethod === 'cash' ? 'CASH_PAYMENT' : 'BANK_PAYMENT';
      const dupCash = await trx.selectFrom('purchaseVoucher').select('purchaseVoucherId').where('docType', '=', type).where('docNo', '=', input.cashNo).$if(!!exceptId, (q) => q.where('purchaseVoucherId', '<>', exceptId!)).executeTakeFirst();
      if (dupCash) throw conflict(`Số phiếu chi "${input.cashNo}" đã tồn tại.`);
    }
  }

  private async assertCostLinks(trx: Trx, input: PurchaseVoucherInput, exceptId: string | null) {
    const links = input.costLinks;
    if (links.length && input.type !== 'stock') throw badRequest('Chỉ phân bổ chi phí mua hàng cho chứng từ mua hàng nhập kho.');
    if (new Set(links.map((l) => l.costVoucherId)).size !== links.length) throw badRequest('Một chứng từ chi phí chỉ chọn một lần.');
    for (const link of links) {
      const [cost] = await this.load(trx, { ids: [link.costVoucherId] });
      if (!cost || !isPurchaseCostVoucher(cost as never)) throw badRequest('Không tìm thấy chứng từ chi phí mua hàng.');
      if (!(link.amount > 0)) throw badRequest(`Nhập số phân bổ của chứng từ chi phí ${cost.voucherNo}.`);
      const used = await sql<{ t: string }>`SELECT COALESCE(SUM(allocated_amount), 0)::text AS t FROM purchase_cost_link WHERE cost_voucher_id = ${link.costVoucherId} AND purchase_voucher_id <> ${exceptId ?? '0'}`.execute(trx.withoutPlugins());
      const left = purchaseCostTotal(cost as never) - Number(used.rows[0]!.t);
      if (link.amount > left) throw badRequest(`Chứng từ chi phí ${cost.voucherNo} chỉ còn ${left.toLocaleString('vi-VN')} chưa phân bổ.`);
    }
  }

  private async assertEditable(trx: Trx, id: string) {
    const returned = await sql`SELECT 1 FROM purchase_return_line WHERE purchase_voucher_line_id IN (SELECT line_id FROM purchase_voucher_line WHERE purchase_voucher_id = ${id}) LIMIT 1`.execute(trx.withoutPlugins());
    if (returned.rows.length) throw conflict('Chứng từ này đã có hàng trả lại, không sửa hoặc xóa được.');
    await assertReceiptNotUsed(trx, { purchaseVoucherId: id });
    const asCost = await trx.selectFrom('purchaseCostLink').select('purchaseVoucherId').where('costVoucherId', '=', id).executeTakeFirst();
    if (asCost) {
      const user = await trx.selectFrom('purchaseVoucher').select('voucherNo').where('purchaseVoucherId', '=', asCost.purchaseVoucherId).executeTakeFirst();
      throw conflict(`Chứng từ chi phí này đã phân bổ vào chứng từ ${user?.voucherNo ?? ''}. Gỡ ở tab "Chi phí" của chứng từ đó trước.`);
    }
  }

  /* ---------- Ghi ---------- */

  private async write(trx: Trx, input: PurchaseVoucherInput, actor: Actor, id: string | null): Promise<string> {
    const { itemId, warehouseId } = await this.resolve(trx, input);
    await this.assertNumbers(trx, input, id);
    await this.assertCostLinks(trx, input, id);
    const costTotal = input.costLinks.reduce((s, l) => s + l.amount, 0);
    const lines = allocateShipping(input.lines.map((l) => ({ ...l, id: l.id ?? '', itemId: itemId.get(l.itemCode)! })) as PurchaseVoucherLine[], input.shippingFee, costTotal, input.costBasis);
    const totals = computeVoucherTotals(lines, input.shippingPayee, input.shippingFee);
    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);

    let invoiceId: string | null = null;
    if (id) {
      const old = await trx.selectFrom('purchaseVoucher').select('purchaseInvoiceId').where('purchaseVoucherId', '=', id).executeTakeFirst();
      invoiceId = old?.purchaseInvoiceId ?? null;
    }
    const hasInvoice = input.invoiceMode === 'attached' && !!input.invoiceNo && !!input.invoiceDate;
    const invoiceValues = {
      direction: 'P',
      invoiceForm: input.invoiceForm || null,
      invoiceSeries: input.invoiceSeries || null,
      invoiceNo: input.invoiceNo,
      invoiceDate: input.invoiceDate,
      accountObjectId: input.supplierId,
      partyName: input.supplierName || null,
      taxCode: input.supplierTaxCode || null,
      address: input.supplierAddress || null,
      totalAmount: vnd(totals.goodsAmount),
      totalDiscount: vnd(totals.discountAmount),
      totalVat: vnd(totals.vatAmount),
      totalPayment: vnd(totals.goodsAmount - totals.discountAmount + totals.vatAmount),
    };
    if (hasInvoice) {
      const dup = await trx.selectFrom('invoice').select('invoiceId').where('direction', '=', 'P').where('invoiceNo', '=', input.invoiceNo).where(sql<boolean>`coalesce(tax_code,'') = ${input.supplierTaxCode}`).where(sql<boolean>`coalesce(invoice_series,'') = ${input.invoiceSeries}`).$if(!!invoiceId, (q) => q.where('invoiceId', '<>', invoiceId!)).executeTakeFirst();
      if (dup) throw conflict(`Hóa đơn ${input.invoiceSeries} ${input.invoiceNo} của nhà cung cấp này đã được nhập.`);
      if (invoiceId) await trx.updateTable('invoice').set({ ...invoiceValues, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('invoiceId', '=', invoiceId).execute();
      else invoiceId = (await trx.insertInto('invoice').values({ ...invoiceValues, createdBy: actor.user.id }).returning('invoiceId').executeTakeFirstOrThrow()).invoiceId;
    }

    const fund = input.isPaid ? await defaultFund(trx, input.paymentMethod === 'cash' ? 'CASH' : 'BANK', 'out') : null;
    const extra = { attached: input.attached, payReason: input.payReason, ...(hasInvoice ? {} : { invoiceForm: input.invoiceForm, invoiceSeries: input.invoiceSeries, invoiceNo: input.invoiceNo, invoiceDate: input.invoiceDate }) };
    const values = {
      businessType: RECEIPT[input.type],
      paymentStatus: input.isPaid ? 'PAID' : 'UNPAID',
      paymentMethod: input.isPaid ? METHOD_TO_DB[input.paymentMethod] : null,
      fundId: fund?.fundId ?? null,
      invoiceReceiptType: input.invoiceMode === 'none' ? 3 : hasInvoice ? 1 : 2,
      purchaseInvoiceId: hasInvoice && input.invoiceMode === 'attached' ? invoiceId : null,
      isPurchaseCost: input.type === 'direct' && input.lines.some((l) => l.debitAccount === PURCHASE_COST_ACCOUNT),
      accountObjectId: input.supplierId,
      vendorName: input.supplierName || null,
      taxCode: input.supplierTaxCode || null,
      address: input.supplierAddress || null,
      employeeId: input.buyerId,
      paymentTerm: input.isPaid ? null : input.paymentTerm,
      dueDays: input.isPaid ? null : input.creditDays,
      dueDate: input.isPaid ? null : input.dueDate,
      currencyCode: input.currencyCode,
      exchangeRate: rate,
      totalAmountOc: totals.goodsAmount,
      totalAmount: vnd(totals.goodsAmount),
      totalDiscountOc: totals.discountAmount,
      totalDiscount: vnd(totals.discountAmount),
      totalVatOc: totals.vatAmount,
      totalVat: vnd(totals.vatAmount),
      totalPaymentOc: totals.totalAmount,
      totalPayment: vnd(totals.totalAmount),
      totalPurchaseCost: costTotal,
      totalValue: totals.stockValue,
      docType: input.isPaid ? (input.paymentMethod === 'cash' ? 'CASH_PAYMENT' : 'BANK_PAYMENT') : null,
      docNo: input.isPaid ? input.cashNo : null,
      postingDate: input.isPaid ? input.cashPostingDate : null,
      docDate: input.isPaid ? input.cashDate : null,
      personName: input.receiver || null,
      description: input.description || null,
      voucherNo: input.voucherNo,
      voucherPostingDate: input.postingDate,
      voucherDate: input.voucherDate,
      delivererName: input.deliverer || null,
      shippingFee: input.shippingFee,
      shippingPayee: input.shippingPayee,
      extra: JSON.stringify(extra),
      isPosted: true,
      postedAt: new Date(),
    };
    let voucherId = id;
    if (id) {
      await trx.updateTable('purchaseVoucher').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date(), rowVersion: sql<number>`row_version + 1` }).where('purchaseVoucherId', '=', id).execute();
      await deleteReceipts(trx, { purchaseVoucherId: id });
      await trx.deleteFrom('purchaseCostLink').where('purchaseVoucherId', '=', id).execute();
      await trx.deleteFrom('purchaseVoucherLine').where('purchaseVoucherId', '=', id).execute();
    } else {
      voucherId = (await trx.insertInto('purchaseVoucher').values({ ...values, createdBy: actor.user.id }).returning('purchaseVoucherId').executeTakeFirstOrThrow()).purchaseVoucherId;
    }

    const lineIds: string[] = [];
    let order = 0;
    for (const l of lines) {
      const orderLine = l.purchaseOrderLineId ? await trx.selectFrom('purchaseOrderLine').select('purchaseOrderId').where('lineId', '=', l.purchaseOrderLineId).executeTakeFirst() : null;
      const row = await trx
        .insertInto('purchaseVoucherLine')
        .values({
          purchaseVoucherId: voucherId!,
          sortOrder: ++order,
          itemId: itemId.get(l.itemCode)!,
          itemName: l.itemName,
          debitAccount: l.debitAccount,
          creditAccount: l.creditAccount,
          unit: l.unit,
          quantity: l.quantity,
          unitPriceAfterTaxOc: l.unitPriceAfterTax,
          unitPriceOc: l.unitPrice,
          amountOc: l.amount,
          amount: vnd(l.amount),
          discountRate: l.discountRate,
          discountAmountOc: l.discountAmount,
          discountAmount: vnd(l.discountAmount),
          purchaseCostAmount: l.costAmount,
          shippingAmount: l.shippingAmount,
          valueAmount: l.stockValue,
          vatDescription: l.vatDescription || null,
          vatRate: l.vatRate,
          vatAmountOc: l.vatAmount,
          vatAmount: vnd(l.vatAmount),
          vatReducedAmount: l.reducedVatAmount,
          vatAccount: l.vatAccount || null,
          expenseItem: l.expenseItem || null,
          department: l.department || null,
          costObject: l.costObject || null,
          project: l.project || null,
          purchaseOrderId: orderLine?.purchaseOrderId ?? null,
          purchaseOrderLineId: l.purchaseOrderLineId,
          purchaseContractNo: l.purchaseContract || null,
          salesContractNo: l.salesContract || null,
          loanAgreementNo: l.loanNo || null,
          statCode: l.statCode || null,
          extra: JSON.stringify({ purchaseGroup: l.purchaseGroup, salesOrder: l.salesOrder }),
        })
        .returning('lineId')
        .executeTakeFirstOrThrow();
      lineIds.push(row.lineId);
    }
    if (input.costLinks.length) {
      await trx.insertInto('purchaseCostLink').values(input.costLinks.map((c) => ({ purchaseVoucherId: voucherId!, costVoucherId: c.costVoucherId, allocatedAmount: c.amount, allocationMethod: input.costBasis === 'quantity' ? 2 : 1 }))).execute();
    }

    if (input.type === 'stock') {
      await insertReceipt(
        trx,
        {
          receiptType: 1,
          docNo: input.voucherNo,
          postingDate: input.postingDate,
          docDate: input.voucherDate,
          accountObjectId: input.supplierId,
          objectName: input.supplierName,
          delivererName: input.deliverer,
          description: input.description,
          employeeId: input.buyerId,
          purchaseVoucherId: voucherId,
          createdBy: actor.user.id,
        },
        lines.map((l, index) => ({
          itemId: itemId.get(l.itemCode)!,
          itemName: l.itemName,
          warehouseId: warehouseId.get(l.warehouseCode)!,
          debitAccount: l.debitAccount,
          unit: l.unit,
          quantity: l.quantity,
          amount: Math.round(vnd(landedValue(l))),
          vatAmount: vnd(l.vatAmount),
          lotNo: l.lotNo,
          expiryDate: l.expiryDate,
          purchaseVoucherLineId: lineIds[index]!,
          expenseItem: l.expenseItem,
          department: l.department,
          costObject: l.costObject,
          project: l.project,
          statCode: l.statCode,
        })),
      );
    }

    // Sổ cái: hàng (Nợ TK kho/chi phí, Có TK công nợ hoặc TK tiền), thuế GTGT đầu vào, phí vận chuyển ghi TK 1562.
    const payCredit = (account: string): Pick<GlEntry, 'creditFundId'> => (input.isPaid && fund && account === fund.accountNo ? { creditFundId: fund.fundId } : {});
    const entries: GlEntry[] = [];
    lines.forEach((l, index) => {
      const base = { refLineId: lineIds[index], accountObjectId: input.supplierId, itemId: itemId.get(l.itemCode)!, description: input.description || l.itemName, expenseItem: l.expenseItem, department: l.department, project: l.project, costObject: l.costObject };
      const goods = l.amount - l.discountAmount;
      entries.push({ ...base, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amountOc: goods, amount: vnd(goods), ...payCredit(l.creditAccount) });
      if (l.vatAmount > 0) entries.push({ ...base, debitAccount: l.vatAccount || '1331', creditAccount: l.creditAccount, amountOc: l.vatAmount, amount: vnd(l.vatAmount), ...payCredit(l.creditAccount) });
    });
    if (input.shippingFee > 0) {
      const credit = lines[0]!.creditAccount;
      entries.push({ debitAccount: PURCHASE_COST_ACCOUNT, creditAccount: credit, amountOc: input.shippingFee, amount: input.shippingFee, accountObjectId: input.supplierId, description: 'Phí vận chuyển', ...payCredit(credit) });
    }
    await replaceGl(trx, { refType: 'PURCHASE_VOUCHER', refId: voucherId!, postingDate: input.isPaid ? input.cashPostingDate : input.postingDate, docDate: input.isPaid ? input.cashDate : input.voucherDate, docNo: input.isPaid ? input.cashNo : input.voucherNo, currencyCode: input.currencyCode }, entries);
    return voucherId!;
  }

  async create(input: PurchaseVoucherInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Chứng từ mua hàng', action: 'add', reference: ref(input) }, trx);
      return (await this.load(trx, { ids: [id] }))[0]!;
    });
  }

  async update(id: string, input: PurchaseVoucherInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id] }) : [];
      if (!before) throw notFound('Không tìm thấy chứng từ mua hàng.');
      await this.assertEditable(trx, id);
      await this.write(trx, input, actor, id);
      const [after] = await this.load(trx, { ids: [id] });
      const labels: Record<string, string> = { voucherNo: 'Số chứng từ', postingDate: 'Ngày hạch toán', supplierName: 'Nhà cung cấp', description: 'Diễn giải', isPaid: 'Thanh toán ngay' };
      const diff = Object.keys(labels).filter((k) => String((before as Record<string, unknown>)[k] ?? '') !== String((after as Record<string, unknown>)[k] ?? '')).map((k) => `- ${labels[k]}: ${(before as Record<string, unknown>)[k]} → ${(after as Record<string, unknown>)[k]}`);
      if (JSON.stringify(before.lines.map(({ id: _i, ...l }) => l)) !== JSON.stringify(after!.lines.map(({ id: _i, ...l }) => l))) diff.push('- Đã sửa các dòng hàng.');
      await this.audit.record(auditActorOf(actor), { object: 'Chứng từ mua hàng', action: 'edit', reference: ref(input), detail: diff.join('\n') || undefined }, trx);
      return after!;
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [voucher] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id] }) : [];
      if (!voucher) throw notFound('Không tìm thấy chứng từ mua hàng.');
      await this.assertEditable(trx, id);
      await deleteReceipts(trx, { purchaseVoucherId: id });
      await trx.deleteFrom('generalLedger').where('refType', '=', 'PURCHASE_VOUCHER').where('refId', '=', id).execute();
      await trx.deleteFrom('purchaseVoucher').where('purchaseVoucherId', '=', id).execute();
      if (voucher.invoiceNo) await sql`DELETE FROM invoice WHERE invoice_id NOT IN (SELECT purchase_invoice_id FROM purchase_voucher WHERE purchase_invoice_id IS NOT NULL) AND direction = 'P' AND invoice_no = ${voucher.invoiceNo}`.execute(trx.withoutPlugins());
      await this.audit.record(auditActorOf(actor), { object: 'Chứng từ mua hàng', action: 'delete', reference: ref(voucher) }, trx);
    });
  }
}
