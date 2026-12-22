import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { computeLine, computeTotals, resolvePurchaseOrderStatus, type PurchaseOrderLine, type PurchaseOrderManualStatus } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { anyId } from '@/common/group';

type Trx = Transaction<DB>;

const num = (label: string) => z.number({ error: `${label} phải là số.` }).min(0, `${label} không được âm.`).max(1e15).default(0);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const optDate = isoDate.nullable().default(null);

const lineSchema = z.object({
  id: z.string().optional(),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: z.string().trim().max(500).default(''),
  specCode: z.string().trim().max(50).default(''),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.').max(50),
  quantity: z.number({ error: 'Số lượng phải là số.' }).gt(0, 'Số lượng phải lớn hơn 0.').max(1e12),
  unitPrice: num('Đơn giá'),
  discountRate: z.number().min(0, 'Tỷ lệ chiết khấu từ 0 đến 100%.').max(100, 'Tỷ lệ chiết khấu từ 0 đến 100%.').default(0),
  vatRate: z.number().min(0).max(100).default(0),
  warehouseCode: z.string().trim().max(50).default(''),
  expectedDate: optDate,
});

export const purchaseOrderSchema = z.object({
  orderNo: z.string().trim().min(1, 'Nhập số đơn hàng.').max(50),
  orderDate: isoDate,
  deliveryDate: optDate,
  supplierId: z.string().regex(/^\d+$/, 'Chọn nhà cung cấp.'),
  supplierName: z.string().trim().max(255).default(''),
  supplierAddress: z.string().trim().max(500).default(''),
  supplierTaxCode: z.string().trim().max(20).default(''),
  description: z.string().trim().max(500).default(''),
  buyerId: z.string().regex(/^\d+$/).nullable().default(null),
  paymentTerm: z.string().trim().max(50).nullable().default(null),
  creditDays: z.number().int().min(0).max(3650).nullable().default(null),
  currencyCode: z.string().regex(/^[A-Z]{3}$/, 'Loại tiền không hợp lệ.').default('VND'),
  exchangeRate: z.number().gt(0, 'Tỷ giá phải lớn hơn 0.').default(1),
  deliveryPlace: z.string().trim().max(500).default(''),
  otherTerms: z.string().trim().max(1000).default(''),
  cukcukNo: z.string().trim().max(50).default(''),
  manualStatus: z.enum(['inProgress', 'completed', 'cancelled']).nullable().default(null),
  lines: z.array(lineSchema).min(1, 'Nhập ít nhất một dòng hàng.'),
});
export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;

const STATUS_TO_NUM = { inProgress: 1, completed: 2, cancelled: 3 } as const;
const NUM_TO_MANUAL = (n: number): PurchaseOrderManualStatus | null => (n === 1 ? 'inProgress' : n === 2 ? 'completed' : n === 3 ? 'cancelled' : null);

export interface OrderListParams {
  from: string;
  to: string;
  status?: string;
}

type Carried = Map<string, { itemId: string; receivedBefore: number }>;

@Injectable()
export class PurchaseOrdersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /** Số đã nhận của từng dòng đơn, tính từ chứng từ mua tham chiếu tới dòng đó (không lưu). */
  private async received(db: Db | Trx, orderIds: string[]) {
    const map = new Map<string, { qty: number; vouchers: Set<string> }>();
    if (orderIds.length === 0) return map;
    const rows = await sql<{ line_id: string; qty: string; doc_no: string }>`
      SELECT pvl.purchase_order_line_id::text AS line_id, pvl.quantity AS qty, pv.voucher_no
      FROM purchase_voucher_line pvl
      JOIN purchase_voucher pv ON pv.purchase_voucher_id = pvl.purchase_voucher_id
      JOIN purchase_order_line pol ON pol.line_id = pvl.purchase_order_line_id
      WHERE pol.purchase_order_id = ANY(${orderIds}::bigint[])`
      .execute(db.withoutPlugins())
      .then((r) => r.rows);
    for (const r of rows) {
      const entry = map.get(r.line_id) ?? { qty: 0, vouchers: new Set<string>() };
      entry.qty += Number(r.qty);
      entry.vouchers.add(r.doc_no);
      map.set(r.line_id, entry);
    }
    return map;
  }

  private async load(db: Db | Trx, where: { ids?: string[]; from?: string; to?: string }) {
    let query = db
      .selectFrom('purchaseOrder as o')
      .leftJoin('accountObject as s', 's.accountObjectId', 'o.accountObjectId')
      .selectAll('o')
      .select('s.objectCode as supplierCode');
    if (where.ids) query = query.where('o.purchaseOrderId', 'in', where.ids);
    if (where.from) query = query.where('o.orderDate', '>=', where.from);
    if (where.to) query = query.where('o.orderDate', '<=', where.to);
    const orders = await query.orderBy('o.orderDate', 'desc').orderBy('o.orderNo', 'desc').execute();
    if (orders.length === 0) return [];
    const ids = orders.map((o) => o.purchaseOrderId);
    const lines = await db
      .selectFrom('purchaseOrderLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .leftJoin('warehouse as w', 'w.warehouseId', 'l.warehouseId')
      .selectAll('l')
      .select(['i.itemCode as itemCode', 'w.warehouseCode as warehouseCode'])
      .where('l.purchaseOrderId', '=', anyId(ids))
      .orderBy('l.sortOrder')
      .execute();
    const received = await this.received(db, ids);
    // Gom dòng theo đơn một lần: dò cả bảng dòng cho từng đơn không chịu nổi vài chục nghìn đơn.
    const linesOf = new Map<string, typeof lines>();
    for (const l of lines) {
      const group = linesOf.get(l.purchaseOrderId);
      if (group) group.push(l);
      else linesOf.set(l.purchaseOrderId, [l]);
    }
    return orders.map((o) => {
      const voucherNos = new Set<string>();
      const orderLines = (linesOf.get(o.purchaseOrderId) ?? [])
        .map((l): PurchaseOrderLine => {
          const r = received.get(l.lineId);
          r?.vouchers.forEach((v) => voucherNos.add(v));
          return computeLine({
            id: l.lineId,
            itemCode: l.itemCode,
            itemName: l.itemName,
            specCode: l.specCode ?? '',
            unit: l.unit,
            quantity: l.quantity,
            receivedQuantity: l.receivedBefore + (r?.qty ?? 0),
            receivedBefore: l.receivedBefore,
            unitPriceAfterTax: 0,
            unitPrice: l.unitPriceOc,
            amount: 0,
            discountRate: l.discountRate,
            discountAmount: 0,
            vatRate: l.vatRate ?? 0,
            vatAmount: 0,
            warehouseCode: l.warehouseCode ?? '',
            expectedDate: l.expectedDate,
          });
        });
      const manualStatus = NUM_TO_MANUAL(o.status);
      return {
        id: o.purchaseOrderId,
        orderNo: o.orderNo,
        orderDate: o.orderDate,
        deliveryDate: o.expectedDate,
        supplierId: o.accountObjectId ?? '',
        supplierCode: o.supplierCode ?? '',
        supplierName: o.vendorName ?? '',
        supplierAddress: o.address ?? '',
        supplierTaxCode: o.taxCode ?? '',
        description: o.description ?? '',
        buyerId: o.employeeId,
        paymentTerm: o.paymentTerm,
        creditDays: o.creditDays,
        currencyCode: o.currencyCode,
        exchangeRate: o.exchangeRate,
        deliveryPlace: o.deliveryPlace ?? '',
        otherTerms: o.otherTerms ?? '',
        cukcukNo: o.cukcukNo ?? '',
        status: resolvePurchaseOrderStatus(manualStatus, orderLines),
        manualStatus,
        hasPurchaseVoucher: voucherNos.size > 0,
        voucherNos: [...voucherNos],
        totalAmount: o.totalPaymentOc,
        lines: orderLines,
      };
    });
  }

  async list(params: OrderListParams) {
    const orders = await this.load(this.db, { from: params.from, to: params.to });
    return orders
      .filter((o) => !params.status || params.status === 'all' || o.status === params.status)
      .map(({ lines: _lines, ...summary }) => summary);
  }

  async get(id: string) {
    const [order] = /^\d+$/.test(id) ? await this.load(this.db, { ids: [id] }) : [];
    if (!order) throw notFound('Không tìm thấy đơn mua hàng.');
    return order;
  }

  async nextOrderNo() {
    const rows = await this.db.selectFrom('purchaseOrder').select('orderNo').where('orderNo', '~', '^DMH[0-9]+$').execute();
    const max = Math.max(10000, ...rows.map((r) => Number(r.orderNo.slice(3))));
    return `DMH${max + 1}`;
  }

  /** Phần chưa nhận của các đơn còn hiệu lực (để chọn khi lập chứng từ mua). */
  async openLines() {
    const orders = await this.load(this.db, {});
    return orders
      .filter((o) => o.status === 'pending' || o.status === 'inProgress')
      .flatMap((o) =>
        o.lines
          .filter((l) => l.quantity > l.receivedQuantity)
          .map((l) => ({
            id: l.id, orderId: o.id, orderNo: o.orderNo, orderDate: o.orderDate, supplierId: o.supplierId, supplierName: o.supplierName,
            itemCode: l.itemCode, itemName: l.itemName, unit: l.unit, warehouseCode: l.warehouseCode, quantity: l.quantity - l.receivedQuantity,
            unitPrice: l.unitPrice, discountRate: l.discountRate, vatRate: l.vatRate,
          })),
      );
  }

  private async resolve(trx: Trx, input: PurchaseOrderInput) {
    const supplier = await trx.selectFrom('accountObject').select(['accountObjectId', 'isVendor']).where('accountObjectId', '=', input.supplierId).executeTakeFirst();
    if (!supplier?.isVendor) throw badRequest('Nhà cung cấp không còn tồn tại trong danh mục.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.buyerId) throw badRequest('Chọn NV mua hàng.');
    if (!input.paymentTerm) throw badRequest('Chọn điều khoản thanh toán.');
    if (input.creditDays === null) throw badRequest('Nhập số ngày được nợ.');
    if (!input.supplierAddress.trim()) throw badRequest('Nhập địa chỉ nhà cung cấp.');
    if (!input.supplierTaxCode.trim()) throw badRequest('Nhập mã số thuế nhà cung cấp.');
    if (input.buyerId) {
      const buyer = await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', input.buyerId).executeTakeFirst();
      if (!buyer?.isEmployee) throw badRequest('NV mua hàng phải là nhân viên đang có trong danh mục.');
    }
    if (input.paymentTerm && !(await trx.selectFrom('catalogEntry').select('code').where('kind', '=', 'PAYMENT_TERM').where('code', '=', input.paymentTerm).executeTakeFirst())) {
      throw badRequest('Điều khoản thanh toán không còn tồn tại.');
    }
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode']).where('itemCode', 'in', [...new Set(input.lines.map((l) => l.itemCode))]).execute();
    const itemId = new Map(items.map((i) => [i.itemCode, i.itemId]));
    const missing = [...new Set(input.lines.map((l) => l.itemCode).filter((c) => !itemId.has(c)))];
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const codes = [...new Set(input.lines.map((l) => l.warehouseCode).filter(Boolean))];
    const warehouses = codes.length ? await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', codes).execute() : [];
    const warehouseId = new Map(warehouses.map((w) => [w.warehouseCode, w.warehouseId]));
    const badWarehouse = codes.filter((c) => !warehouseId.has(c));
    if (badWarehouse.length) throw badRequest(`Kho không còn tồn tại: ${badWarehouse.join(', ')}.`);
    return { itemId, warehouseId };
  }

  private async write(trx: Trx, input: PurchaseOrderInput, actor: Actor, id: string | null): Promise<string> {
    const dup = await trx.selectFrom('purchaseOrder').select('purchaseOrderId').where(sql<boolean>`lower(order_no) = ${input.orderNo.toLocaleLowerCase('vi')}`).$if(!!id, (q) => q.where('purchaseOrderId', '<>', id!)).executeTakeFirst();
    if (dup) throw conflict(`Số đơn hàng "${input.orderNo}" đã tồn tại.`);
    const { itemId, warehouseId } = await this.resolve(trx, input);
    const lines = input.lines.map((l) => computeLine({ ...(l as unknown as PurchaseOrderLine), id: l.id ?? '', receivedQuantity: 0 }));
    const totals = computeTotals(lines);
    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const values = {
      orderNo: input.orderNo,
      orderDate: input.orderDate,
      accountObjectId: input.supplierId,
      vendorName: input.supplierName || null,
      address: input.supplierAddress || null,
      taxCode: input.supplierTaxCode || null,
      employeeId: input.buyerId,
      expectedDate: input.deliveryDate,
      paymentTerm: input.paymentTerm,
      creditDays: input.creditDays,
      description: input.description || null,
      status: input.manualStatus ? STATUS_TO_NUM[input.manualStatus] : 0,
      currencyCode: input.currencyCode,
      exchangeRate: rate,
      deliveryPlace: input.deliveryPlace || null,
      otherTerms: input.otherTerms || null,
      cukcukNo: input.cukcukNo || null,
      totalAmountOc: totals.goodsAmount,
      totalAmount: vnd(totals.goodsAmount),
      totalDiscountOc: totals.discountAmount,
      totalDiscount: vnd(totals.discountAmount),
      totalVatOc: totals.vatAmount,
      totalVat: vnd(totals.vatAmount),
      totalPaymentOc: totals.payableAmount,
      totalPayment: vnd(totals.payableAmount),
    };
    let orderId = id;
    if (id) {
      await trx.updateTable('purchaseOrder').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('purchaseOrderId', '=', id).execute();
      await this.replaceLines(trx, id, lines, itemId, warehouseId);
    } else {
      orderId = (await trx.insertInto('purchaseOrder').values({ ...values, createdBy: actor.user.id }).returning('purchaseOrderId').executeTakeFirstOrThrow()).purchaseOrderId;
      await this.insertLines(trx, orderId, lines, itemId, warehouseId);
    }
    return orderId!;
  }

  private async insertLines(trx: Trx, orderId: string, lines: PurchaseOrderLine[], itemId: Map<string, string>, warehouseId: Map<string, string>, carried: Carried = new Map()) {
    if (lines.length === 0) return;
    // Số đã nhận từ trước (MISA) đi theo dòng cũ, trừ khi dòng đổi sang mặt hàng khác.
    const receivedBefore = (l: PurchaseOrderLine) => {
      const old = carried.get(l.id);
      return old && old.itemId === itemId.get(l.itemCode) ? old.receivedBefore : 0;
    };
    await trx
      .insertInto('purchaseOrderLine')
      .values(
        lines.map((l, index) => ({
          purchaseOrderId: orderId,
          sortOrder: index + 1,
          warehouseId: l.warehouseCode ? warehouseId.get(l.warehouseCode)! : null,
          itemId: itemId.get(l.itemCode)!,
          itemName: l.itemName,
          specCode: l.specCode || null,
          unit: l.unit,
          quantity: l.quantity,
          unitPriceOc: l.unitPrice,
          amountOc: l.amount,
          amount: l.amount,
          discountRate: l.discountRate,
          discountAmountOc: l.discountAmount,
          discountAmount: l.discountAmount,
          vatRate: l.vatRate,
          vatAmountOc: l.vatAmount,
          vatAmount: l.vatAmount,
          expectedDate: l.expectedDate,
          receivedBefore: receivedBefore(l),
        })),
      )
      .execute();
  }

  /** Sửa đơn: giữ nguyên dòng đã có chứng từ nhận hàng tham chiếu (khóa ngoại), chỉ thay các dòng còn lại. */
  private async replaceLines(trx: Trx, orderId: string, lines: PurchaseOrderLine[], itemId: Map<string, string>, warehouseId: Map<string, string>) {
    const referenced = await sql<{ line_id: string }>`SELECT DISTINCT purchase_order_line_id::text AS line_id FROM purchase_voucher_line WHERE purchase_order_line_id IN (SELECT line_id FROM purchase_order_line WHERE purchase_order_id = ${orderId})`.execute(trx.withoutPlugins()).then((r) => r.rows);
    const before = await trx.selectFrom('purchaseOrderLine').select(['lineId', 'itemId', 'receivedBefore']).where('purchaseOrderId', '=', orderId).where('receivedBefore', '>', 0).execute();
    const carried: Carried = new Map(before.map((r) => [r.lineId, r]));
    if (referenced.length === 0) {
      await trx.deleteFrom('purchaseOrderLine').where('purchaseOrderId', '=', orderId).execute();
      await this.insertLines(trx, orderId, lines, itemId, warehouseId, carried);
      return;
    }
    // Có dòng đã nhận hàng: chỉ cho sửa các dòng đó tại chỗ (cùng mã hàng), không xóa, không đổi mã hàng.
    const keep = new Set(referenced.map((r) => r.line_id));
    const incoming = new Map(lines.filter((l) => keep.has(l.id)).map((l) => [l.id, l]));
    if ([...keep].some((id) => !incoming.has(id))) throw badRequest('Đơn hàng đã có chứng từ mua tham chiếu, không xóa được dòng đã nhận hàng.');
    for (const l of incoming.values()) {
      await trx.updateTable('purchaseOrderLine').set({ quantity: l.quantity, unitPriceOc: l.unitPrice, amountOc: l.amount, amount: l.amount, discountRate: l.discountRate, discountAmountOc: l.discountAmount, discountAmount: l.discountAmount, vatRate: l.vatRate, vatAmountOc: l.vatAmount, vatAmount: l.vatAmount, expectedDate: l.expectedDate }).where('lineId', '=', l.id).execute();
    }
    await trx.deleteFrom('purchaseOrderLine').where('purchaseOrderId', '=', orderId).where('lineId', 'not in', [...keep]).execute();
    await this.insertLines(trx, orderId, lines.filter((l) => !keep.has(l.id)), itemId, warehouseId, carried);
  }

  async create(input: PurchaseOrderInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Đơn mua hàng', action: 'add', reference: `Số: ${input.orderNo}` }, trx);
      return (await this.load(trx, { ids: [id] }))[0]!;
    });
  }

  async update(id: string, input: PurchaseOrderInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id] }) : [];
      if (!before) throw notFound('Không tìm thấy đơn mua hàng.');
      await this.write(trx, input, actor, id);
      const [after] = await this.load(trx, { ids: [id] });
      const a = before as Record<string, unknown>;
      const b = after as Record<string, unknown>;
      const labels: Record<string, string> = { orderNo: 'Số đơn hàng', orderDate: 'Ngày đơn hàng', supplierName: 'Nhà cung cấp', deliveryDate: 'Ngày giao hàng', paymentTerm: 'Điều khoản thanh toán', description: 'Diễn giải', totalAmount: 'Giá trị đơn hàng', manualStatus: 'Tình trạng' };
      const lines = Object.keys(labels).filter((k) => String(a[k] ?? '') !== String(b[k] ?? '')).map((k) => `- ${changed(labels[k]!, a[k], b[k])}`);
      if (JSON.stringify(before.lines.map(({ id: _i, receivedQuantity: _r, ...l }) => l)) !== JSON.stringify(after!.lines.map(({ id: _i, receivedQuantity: _r, ...l }) => l))) lines.push('- Đã sửa các dòng hàng.');
      await this.audit.record(auditActorOf(actor), { object: 'Đơn mua hàng', action: 'edit', reference: `Số: ${input.orderNo}`, detail: lines.join('\n') || undefined }, trx);
      return after!;
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [order] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id] }) : [];
      if (!order) throw notFound('Không tìm thấy đơn mua hàng.');
      // [GIẢ ĐỊNH] Đơn đã có chứng từ mua tham chiếu thì không cho xóa.
      if (order.hasPurchaseVoucher) throw conflict('Đơn hàng đã có chứng từ mua tham chiếu, không thể xóa.');
      await trx.deleteFrom('purchaseOrder').where('purchaseOrderId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Đơn mua hàng', action: 'delete', reference: `Số: ${order.orderNo}` }, trx);
    });
  }
}
