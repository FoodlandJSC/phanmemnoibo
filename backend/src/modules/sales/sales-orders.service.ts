import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { computeSalesOrderLine, computeSalesOrderTotals, resolveSalesOrderStatus, SALES_ORDER_STATUS_LABEL, salesNumberOf, type OpenSalesOrderLine, type QuoteSourceLine, type SalesOrderLineInput, type SalesOrderManualStatus } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { assertOwnCustomer, ownDocsOf } from '@/common/ownership';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { anyId } from '@/common/group';
import { deliveryDays, orderLockReason } from './sales-lock';

type Trx = Transaction<DB>;
type Conn = Db | Trx;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const str = (max = 255) => z.string().trim().max(max).default('');
const money = z.number().min(0).max(1e15).default(0);

const lineSchema = z.object({
  id: z.string().default(''),
  itemId: z.string().default(''),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: str(500),
  warehouseCode: str(50),
  isPromotion: z.boolean().default(false),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.').max(50),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.').max(1e12),
  unitPrice: money,
  amount: money,
  vatRate: z.number().min(0).max(100).default(0),
  vatAmount: money,
  discountRate: z.number().min(0).max(100).default(0),
  discountAmount: money,
});

export const salesOrderSchema = z.object({
  orderNo: z.string().trim().min(1, 'Nhập số đơn hàng.').max(50),
  orderDate: isoDate,
  deliveryDate: isoDate.nullable().default(null),
  customerId: z.string().regex(/^\d+$/, 'Chọn khách hàng.'),
  customerName: str(),
  address: str(500),
  taxCode: str(20),
  receiverName: str(),
  description: str(500),
  salesPersonId: z.string().regex(/^\d+$/).nullable().default(null),
  paymentTerm: z.string().trim().max(50).nullable().default(null),
  creditDays: z.number().int().min(0).max(3650).nullable().default(null),
  referenceNote: str(500),
  quotationId: z.string().regex(/^\d+$/).nullable().default(null),
  calcCost: z.boolean().default(false),
  deliveryPlace: str(500),
  otherTerms: str(1000),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  exchangeRate: z.number().gt(0).default(1),
  manualStatus: z.enum(['inProgress', 'completed', 'cancelled']).nullable().default(null),
  lines: z.array(lineSchema).min(1, 'Nhập ít nhất một dòng hàng.'),
});
export type SalesOrderInput = z.infer<typeof salesOrderSchema>;

const STATUS_TO_NUM = { inProgress: 1, completed: 2, cancelled: 3 } as const;
const NUM_TO_MANUAL = (n: number): SalesOrderManualStatus | null => (n === 1 ? 'inProgress' : n === 2 ? 'completed' : n === 3 ? 'cancelled' : null);

const num = (n: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(n);
type AuditLine = { id?: string; itemCode: string; itemName: string; unit: string; quantity: number; unitPrice: number; discountRate?: number; vatRate?: number; warehouseCode?: string };
const lineName = (l: AuditLine) => `${l.itemName || l.itemCode} (${l.itemCode})`;
const lineText = (l: AuditLine) => `${lineName(l)}: ${num(l.quantity)} ${l.unit} × ${num(l.unitPrice)}`;

/** Nội dung các dòng hàng khi lập đơn, để về sau biết đơn lúc đầu đặt gì. */
export const describeLines = (lines: AuditLine[]) => ['Các dòng hàng:', ...lines.map((l) => `- ${lineText(l)}`)].join('\n');

/** So dòng hàng trước và sau khi sửa: mặt hàng nào đổi số lượng, đơn giá..., thêm hoặc bỏ dòng nào. */
export function describeLineChanges(before: AuditLine[], after: AuditLine[]): string[] {
  const out: string[] = [];
  const left = [...before];
  for (const now of after) {
    const index = left.findIndex((b) => (now.id && b.id === now.id) || (!now.id && b.itemCode === now.itemCode));
    const old = index >= 0 ? left.splice(index, 1)[0]! : null;
    if (!old) {
      out.push(`- Thêm dòng: ${lineText(now)}`);
      continue;
    }
    const diffs: string[] = [];
    if (old.itemCode !== now.itemCode) diffs.push(`mặt hàng ${old.itemCode} → ${now.itemCode}`);
    if (old.quantity !== now.quantity) diffs.push(`số lượng ${num(old.quantity)} → ${num(now.quantity)}`);
    if (old.unit !== now.unit) diffs.push(`đơn vị ${old.unit} → ${now.unit}`);
    if (old.unitPrice !== now.unitPrice) diffs.push(`đơn giá ${num(old.unitPrice)} → ${num(now.unitPrice)}`);
    if ((old.discountRate ?? 0) !== (now.discountRate ?? 0)) diffs.push(`chiết khấu ${num(old.discountRate ?? 0)}% → ${num(now.discountRate ?? 0)}%`);
    if ((old.vatRate ?? 0) !== (now.vatRate ?? 0)) diffs.push(`thuế ${num(old.vatRate ?? 0)}% → ${num(now.vatRate ?? 0)}%`);
    if ((old.warehouseCode ?? '') !== (now.warehouseCode ?? '')) diffs.push(`kho ${old.warehouseCode || '(trống)'} → ${now.warehouseCode || '(trống)'}`);
    if (diffs.length) out.push(`- ${lineName(now)}: ${diffs.join(', ')}`);
  }
  for (const gone of left) out.push(`- Bỏ dòng: ${lineText(gone)}`);
  return out;
}

@Injectable()
export class SalesOrdersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /** Số đã giao và chứng từ bán tham chiếu của từng dòng đơn: tính từ chứng từ bán, không lưu. */
  private async delivered(db: Conn, orderIds: string[]) {
    const rows = await sql<{ line_id: string; qty: string; voucher_id: string; posting_date: string; voucher_date: string; voucher_no: string; cash_no: string | null; is_paid: boolean; invoice_no: string | null; invoiced: boolean; payable: string; created_by: string | null; net: string }>`
      SELECT l.sales_order_line_id::text AS line_id, l.quantity::text AS qty, v.sales_voucher_id::text AS voucher_id, v.posting_date::text AS posting_date, v.doc_date::text AS voucher_date,
             COALESCE(v.voucher_no, '') AS voucher_no, v.cash_no, (v.payment_status = 'PAID') AS is_paid, inv.invoice_no, (v.is_with_invoice OR v.is_invoiced) AS invoiced,
             v.total_payment_oc::text AS payable, v.created_by::text AS created_by, (l.amount_oc - l.discount_amount_oc + l.vat_amount_oc)::text AS net
      FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id LEFT JOIN invoice inv ON inv.invoice_id = v.invoice_id
      WHERE l.sales_order_id = ANY(${orderIds}::bigint[])`.execute(db.withoutPlugins());
    return rows.rows;
  }

  private async load(db: Conn, where: { ids?: string[]; from?: string; to?: string; owner?: string | null }) {
    let q = db.selectFrom('salesOrder as o').leftJoin('accountObject as c', 'c.accountObjectId', 'o.accountObjectId').selectAll('o').select('c.objectCode as customerCode');
    if (where.ids) q = q.where('o.salesOrderId', 'in', where.ids);
    if (where.owner) q = q.where('o.createdBy', '=', where.owner);
    if (where.from) q = q.where('o.orderDate', '>=', where.from);
    if (where.to) q = q.where('o.orderDate', '<=', where.to);
    const orders = await q.orderBy('o.orderDate', 'desc').orderBy('o.orderNo', 'desc').execute();
    if (orders.length === 0) return [];
    const ids = orders.map((o) => o.salesOrderId);
    const lines = await db
      .selectFrom('salesOrderLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .leftJoin('warehouse as w', 'w.warehouseId', 'l.warehouseId')
      .selectAll('l')
      .select(['i.itemCode', 'w.warehouseCode'])
      .where('l.salesOrderId', '=', anyId(ids))
      .orderBy('l.sortOrder')
      .execute();
    const delivered = await this.delivered(db, ids);
    const { today, days } = await deliveryDays(db, [...new Set(delivered.map((d) => d.voucher_id))]);
    // Gom một lần theo đơn: dò cả bảng dòng cho từng đơn rất chậm khi có hàng nghìn đơn.
    const linesOf = new Map<string, typeof lines>();
    const orderOfLine = new Map<string, string>();
    for (const l of lines) {
      orderOfLine.set(l.lineId, l.salesOrderId);
      const group = linesOf.get(l.salesOrderId);
      if (group) group.push(l);
      else linesOf.set(l.salesOrderId, [l]);
    }
    const deliveredOf = new Map<string, typeof delivered>();
    for (const d of delivered) {
      const orderId = orderOfLine.get(d.line_id!);
      if (!orderId) continue;
      const group = deliveredOf.get(orderId);
      if (group) group.push(d);
      else deliveredOf.set(orderId, [d]);
    }
    return orders.map((o) => {
      const e = (o.extra ?? {}) as Record<string, any>;
      const own = linesOf.get(o.salesOrderId) ?? [];
      const mine = deliveredOf.get(o.salesOrderId) ?? [];
      const orderLines = own.map((l) => {
        const x = (l.extra ?? {}) as Record<string, any>;
        return computeKeep({
          id: l.lineId, itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, warehouseCode: l.warehouseCode ?? '', isPromotion: !!x.isPromotion, unit: l.unit, quantity: l.quantity,
          deliveredQuantity: mine.filter((d) => d.line_id === l.lineId).reduce((s, d) => s + Number(d.qty), l.deliveredBefore),
          deliveredBefore: l.deliveredBefore,
          unitPrice: l.unitPriceOc, amount: l.amountOc, vatRate: l.vatRate ?? 0, vatAmount: l.vatAmountOc, discountRate: l.discountRate, discountAmount: l.discountAmountOc,
        });
      });
      const voucherMap = new Map<string, { id: string; postingDate: string; voucherDate: string; voucherNo: string; invoiceNo: string; payableAmount: number; invoiced: boolean; amount: number }>();
      // Số đã giao tính đủ; tổ bán thì không liệt kê chứng từ bán do người khác lập từ đơn này.
      for (const d of where.owner ? mine.filter((x) => x.created_by === where.owner) : mine) {
        const entry = voucherMap.get(d.voucher_id) ?? { id: d.voucher_id, postingDate: d.posting_date, voucherDate: d.voucher_date, voucherNo: salesNumberOf({ isPaid: d.is_paid, voucherNo: d.voucher_no, cashNo: d.cash_no ?? '' }), invoiceNo: d.invoice_no ?? '', payableAmount: Number(d.payable), invoiced: d.invoiced, amount: 0 };
        entry.amount += Number(d.net);
        voucherMap.set(d.voucher_id, entry);
      }
      const manual = NUM_TO_MANUAL(o.status);
      return {
        id: o.salesOrderId, orderNo: o.orderNo, orderDate: o.orderDate, deliveryDate: o.deliveryDate, customerId: o.accountObjectId ?? '', customerCode: o.customerCode ?? '', customerName: o.customerName ?? '',
        address: o.address ?? '', taxCode: o.taxCode ?? '', receiverName: o.contactName ?? '', description: o.description ?? '', salesPersonId: o.employeeId, paymentTerm: o.paymentTerm, creditDays: e.creditDays ?? null,
        referenceNote: e.referenceNote ?? '', quotationId: o.quotationId, calcCost: !!e.calcCost, deliveryPlace: o.deliveryAddress ?? '', otherTerms: e.otherTerms ?? '', currencyCode: o.currencyCode, exchangeRate: o.exchangeRate,
        manualStatus: manual,
        status: resolveSalesOrderStatus(manual, orderLines),
        vouchers: [...voucherMap.values()].map(({ invoiced: _i, amount: _a, ...v }) => v),
        totalAmount: computeSalesOrderTotals(orderLines).payableAmount,
        invoicedAmount: [...voucherMap.values()].filter((v) => v.invoiced).reduce((s, v) => s + v.amount, o.invoicedBefore),
        lockedReason: orderLockReason(orderLines, [...voucherMap.keys()], days, today),
        lines: orderLines,
      };
    });
  }

  list(params: { from: string; to: string }, owner: string | null = null) {
    return this.load(this.db, { ...params, owner });
  }

  async get(id: string, owner: string | null = null) {
    const [order] = /^\d+$/.test(id) ? await this.load(this.db, { ids: [id], owner }) : [];
    if (!order) throw notFound('Không tìm thấy đơn đặt hàng.');
    return order;
  }

  nextNo() {
    return nextNumber(this.db, 'DDH', 4, 0, [{ table: 'sales_order', column: 'order_no' }]);
  }

  /** Phần chưa giao của các đơn còn hiệu lực, để chọn vào chứng từ bán. */
  async openLines(owner: string | null = null): Promise<OpenSalesOrderLine[]> {
    const orders = await this.load(this.db, { owner });
    return orders
      .filter((o) => o.status === 'pending' || o.status === 'inProgress')
      .flatMap((o) =>
        o.lines.filter((l) => l.quantity > l.deliveredQuantity).map((l) => ({
          id: l.id, orderId: o.id, orderNo: o.orderNo, orderDate: o.orderDate, customerId: o.customerId, customerCode: o.customerCode, customerName: o.customerName, description: o.description,
          statusLabel: SALES_ORDER_STATUS_LABEL[o.status], itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, warehouseCode: l.warehouseCode, isPromotion: l.isPromotion, unit: l.unit,
          quantity: l.quantity - l.deliveredQuantity, unitPrice: l.unitPrice, vatRate: l.vatRate, discountRate: l.discountRate,
        })),
      );
  }

  /** Dòng báo giá, để lập chứng từ bán hoặc đơn đặt hàng. */
  async quoteLines(owner: string | null = null): Promise<QuoteSourceLine[]> {
    const rows = await sql<{ id: string; quote_id: string; quote_no: string; quote_date: string; valid_until: string | null; note: string | null; currency: string; customer_id: string; customer_name: string | null; item_id: string; item_code: string; item_name: string; is_promotion: boolean; unit: string; quantity: string; price: string; vat: string | null; discount: string }>`
      SELECT l.line_id::text AS id, q.quotation_id::text AS quote_id, q.quotation_no AS quote_no, q.quotation_date AS quote_date, q.valid_until, q.description AS note, q.currency_code AS currency,
             q.account_object_id::text AS customer_id, q.customer_name, l.item_id::text, i.item_code, l.item_name, l.is_promotion, l.unit, l.quantity::text, l.unit_price_oc::text AS price, l.vat_rate::text AS vat, l.discount_rate::text AS discount
      FROM quotation_line l JOIN quotation q ON q.quotation_id = l.quotation_id JOIN item i ON i.item_id = l.item_id ${owner ? sql`WHERE q.created_by = ${owner}` : sql``} ORDER BY q.quotation_date DESC, q.quotation_no DESC, l.sort_order`.execute(this.db.withoutPlugins());
    return rows.rows.map((r) => ({ id: r.id, quoteId: r.quote_id, quoteNo: r.quote_no, quoteDate: r.quote_date, validUntil: r.valid_until, description: r.note ?? '', currencyCode: r.currency, customerId: r.customer_id, customerName: r.customer_name ?? '', itemId: r.item_id, itemCode: r.item_code, itemName: r.item_name, isPromotion: r.is_promotion, unit: r.unit, quantity: Number(r.quantity), unitPrice: Number(r.price), vatRate: Number(r.vat ?? 0), discountRate: Number(r.discount) }));
  }

  private async write(trx: Trx, input: SalesOrderInput, actor: Actor, orderId: string | null) {
    if (input.deliveryDate && input.deliveryDate < input.orderDate) throw badRequest('Ngày giao hàng không được trước ngày đơn hàng.');
    const dup = await trx.selectFrom('salesOrder').select('salesOrderId').where(sql<boolean>`lower(order_no) = ${input.orderNo.toLocaleLowerCase('vi')}`).$if(!!orderId, (q) => q.where('salesOrderId', '<>', orderId!)).executeTakeFirst();
    if (dup) throw conflict(`Số đơn hàng "${input.orderNo}" đã tồn tại.`);
    const customer = await trx.selectFrom('accountObject').select('isCustomer').where('accountObjectId', '=', input.customerId).executeTakeFirst();
    if (!customer?.isCustomer) throw badRequest('Khách hàng không còn tồn tại trong danh mục.');
    await assertOwnCustomer(trx, actor, input.customerId);
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.salesPersonId) throw badRequest('Chọn NV bán hàng.');
    if (!input.paymentTerm) throw badRequest('Chọn điều khoản thanh toán.');
    if (input.creditDays === null || input.creditDays === undefined) throw badRequest('Nhập số ngày được nợ.');
    if (input.salesPersonId && !(await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', input.salesPersonId).where('isEmployee', '=', true).executeTakeFirst())) throw badRequest('NV bán hàng phải là nhân viên đang có trong danh mục.');
    const codes = [...new Set(input.lines.map((l) => l.itemCode))];
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode']).where('itemCode', 'in', codes).execute();
    const itemId = new Map(items.map((i) => [i.itemCode, i.itemId]));
    const missing = codes.filter((c) => !itemId.has(c));
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const whCodes = [...new Set(input.lines.map((l) => l.warehouseCode).filter(Boolean))];
    const wh = whCodes.length ? await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', whCodes).execute() : [];
    const warehouseId = new Map(wh.map((w) => [w.warehouseCode, w.warehouseId]));
    const badWh = whCodes.filter((c) => !warehouseId.has(c));
    if (badWh.length) throw badRequest(`Kho không còn tồn tại: ${badWh.join(', ')}.`);

    const lines = input.lines.map((l) => computeSalesOrderLine({ ...l, itemId: itemId.get(l.itemCode)! } as SalesOrderLineInput));
    const totals = computeSalesOrderTotals(lines);
    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const values = {
      orderNo: input.orderNo, orderDate: input.orderDate, quotationId: input.quotationId, accountObjectId: input.customerId, customerName: input.customerName || null, address: input.address || null,
      taxCode: input.taxCode || null, contactName: input.receiverName || null, employeeId: input.salesPersonId, deliveryDate: input.deliveryDate, deliveryAddress: input.deliveryPlace || null,
      paymentTerm: input.paymentTerm, description: input.description || null, status: input.manualStatus ? STATUS_TO_NUM[input.manualStatus] : 0, currencyCode: input.currencyCode, exchangeRate: rate,
      totalAmountOc: totals.goodsAmount, totalAmount: vnd(totals.goodsAmount), totalDiscountOc: totals.discountAmount, totalDiscount: vnd(totals.discountAmount),
      totalVatOc: totals.vatAmount, totalVat: vnd(totals.vatAmount), totalPaymentOc: totals.payableAmount, totalPayment: vnd(totals.payableAmount),
      extra: JSON.stringify({ creditDays: input.creditDays, referenceNote: input.referenceNote, calcCost: input.calcCost, otherTerms: input.otherTerms }),
    };
    let id = orderId;
    // Số đã giao từ trước (MISA) đi theo dòng cũ, trừ khi dòng đổi sang mặt hàng khác.
    const before = orderId ? await trx.selectFrom('salesOrderLine').select(['lineId', 'itemId', 'deliveredBefore']).where('salesOrderId', '=', orderId).where('deliveredBefore', '>', 0).execute() : [];
    const carried = new Map(before.map((r) => [r.lineId, r]));
    const deliveredBefore = (l: (typeof lines)[number]) => {
      const old = carried.get(l.id);
      return old && old.itemId === l.itemId ? old.deliveredBefore : 0;
    };
    const insertLines = async (list: typeof lines) => {
      if (list.length === 0) return;
      await trx.insertInto('salesOrderLine').values(list.map((l, index) => ({
        salesOrderId: id!, sortOrder: index + 1000 + index, warehouseId: l.warehouseCode ? warehouseId.get(l.warehouseCode)! : null, itemId: l.itemId, itemName: l.itemName, unit: l.unit, quantity: l.quantity,
        unitPriceOc: l.unitPrice, amountOc: l.amount, amount: vnd(l.amount), discountRate: l.discountRate, discountAmountOc: l.discountAmount, discountAmount: vnd(l.discountAmount),
        vatRate: l.vatRate, vatAmountOc: l.vatAmount, vatAmount: vnd(l.vatAmount), extra: JSON.stringify({ isPromotion: l.isPromotion }),
        deliveredBefore: deliveredBefore(l),
      }))).execute();
    };
    if (id) {
      await trx.updateTable('salesOrder').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('salesOrderId', '=', id).execute();
      // Dòng đã có chứng từ bán thì giữ lại (khóa ngoại), chỉ sửa tại chỗ; không được bỏ khỏi đơn.
      const referenced = await sql<{ line_id: string }>`SELECT DISTINCT sales_order_line_id::text AS line_id FROM sales_voucher_line WHERE sales_order_id = ${id} AND sales_order_line_id IS NOT NULL`.execute(trx.withoutPlugins());
      const keep = new Set(referenced.rows.map((r) => r.line_id));
      const incoming = new Map(lines.filter((l) => keep.has(l.id)).map((l) => [l.id, l]));
      for (const k of keep) if (!incoming.has(k)) {
        const gone = await trx.selectFrom('salesOrderLine as l').innerJoin('item as i', 'i.itemId', 'l.itemId').select('i.itemCode').where('l.lineId', '=', k).executeTakeFirst();
        throw badRequest(`${gone?.itemCode ?? ''}: dòng này đã có chứng từ bán tham chiếu, không bỏ khỏi đơn được.`);
      }
      for (const l of incoming.values()) {
        await trx.updateTable('salesOrderLine').set({ quantity: l.quantity, unitPriceOc: l.unitPrice, amountOc: l.amount, amount: vnd(l.amount), discountRate: l.discountRate, discountAmountOc: l.discountAmount, discountAmount: vnd(l.discountAmount), vatRate: l.vatRate, vatAmountOc: l.vatAmount, vatAmount: vnd(l.vatAmount), warehouseId: l.warehouseCode ? warehouseId.get(l.warehouseCode)! : null, extra: JSON.stringify({ isPromotion: l.isPromotion }) }).where('lineId', '=', l.id).execute();
      }
      await trx.deleteFrom('salesOrderLine').where('salesOrderId', '=', id).$if(keep.size > 0, (q) => q.where('lineId', 'not in', [...keep])).execute();
      await insertLines(lines.filter((l) => !keep.has(l.id)));
      await sql`UPDATE sales_order_line SET sort_order = r.n FROM (SELECT line_id, ROW_NUMBER() OVER (ORDER BY sort_order, line_id) AS n FROM sales_order_line WHERE sales_order_id = ${id}) r WHERE sales_order_line.line_id = r.line_id`.execute(trx);
    } else {
      id = (await trx.insertInto('salesOrder').values({ ...values, createdBy: actor.user.id }).returning('salesOrderId').executeTakeFirstOrThrow()).salesOrderId;
      await insertLines(lines);
      await sql`UPDATE sales_order_line SET sort_order = r.n FROM (SELECT line_id, ROW_NUMBER() OVER (ORDER BY sort_order, line_id) AS n FROM sales_order_line WHERE sales_order_id = ${id}) r WHERE sales_order_line.line_id = r.line_id`.execute(trx);
    }
    return id!;
  }

  async create(input: SalesOrderInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Đơn đặt hàng', action: 'add', reference: `Số: ${input.orderNo}`, detail: describeLines(input.lines) }, trx);
      return (await this.load(trx, { ids: [id] }))[0]!;
    });
  }

  async update(id: string, input: SalesOrderInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id], owner: ownDocsOf(actor) }) : [];
      if (!before) throw notFound('Không tìm thấy đơn đặt hàng.');
      if (before.lockedReason) throw conflict(before.lockedReason);
      await this.write(trx, input, actor, id);
      const [after] = await this.load(trx, { ids: [id] });
      const labels: Record<string, string> = { orderNo: 'Số đơn hàng', orderDate: 'Ngày đơn hàng', customerName: 'Khách hàng', deliveryDate: 'Ngày giao hàng', description: 'Diễn giải', totalAmount: 'Giá trị đơn hàng', manualStatus: 'Tình trạng' };
      const diff = Object.keys(labels).filter((k) => String((before as Record<string, unknown>)[k] ?? '') !== String((after as Record<string, unknown>)[k] ?? '')).map((k) => `- ${labels[k]}: ${(before as Record<string, unknown>)[k] ?? ''} → ${(after as Record<string, unknown>)[k] ?? ''}`);
      diff.push(...describeLineChanges(before.lines, input.lines));
      await this.audit.record(auditActorOf(actor), { object: 'Đơn đặt hàng', action: 'edit', reference: `Số: ${input.orderNo}`, detail: diff.join('\n') || undefined }, trx);
      return after!;
    });
  }

  /** Lịch sử lập, sửa đơn: ai làm lúc nào, đổi gì. Người bán chỉ xem được của đơn mình lập. */
  async history(id: string, owner: string | null) {
    const [order] = /^\d+$/.test(id) ? await this.load(this.db, { ids: [id], owner }) : [];
    if (!order) throw notFound('Không tìm thấy đơn đặt hàng.');
    return this.audit.forReference('Đơn đặt hàng', `Số: ${order.orderNo}`);
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [order] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id], owner: ownDocsOf(actor) }) : [];
      if (!order) throw notFound('Không tìm thấy đơn đặt hàng.');
      if (order.vouchers.length) throw conflict('Đơn hàng đã có chứng từ bán tham chiếu, không xóa được.');
      await trx.deleteFrom('salesOrder').where('salesOrderId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Đơn đặt hàng', action: 'delete', reference: `Số: ${order.orderNo}` }, trx);
    });
  }
}

function computeKeep<T>(line: T): T {
  return line;
}
