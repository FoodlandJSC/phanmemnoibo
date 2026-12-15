import { Body, Controller, Get, HttpCode, Injectable, Module, Param, Post } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import { isSalesIssued, salesNumberOf, type Arrival, type DeliveryConfirmInput, type SalesVoucher, type Shipment, type ShipmentStatus } from '@foodland/shared';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { ZodPipe } from '@/common/zod.pipe';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { SalesModule } from '../sales/sales.module';
import { SalesVouchersService } from '../sales/sales-vouchers.service';

const confirmSchema = z.object({
  ids: z.array(z.string().regex(/^\d+$/)).min(1, 'Chọn chứng từ cần giao.'),
  status: z.enum(['shipping', 'delivered']),
  at: z.string().regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/, 'Thời điểm không đúng định dạng.'),
  deliverer: z.string().trim().min(1, 'Nhập người giao.').max(255),
  note: z.string().trim().max(500).default(''),
});

interface Record_ {
  sales_voucher_id: string;
  shipped_at: string | null;
  delivered_at: string | null;
  deliverer: string;
  note: string | null;
  confirmed_by: string | null;
}

const statusOf = (record: Record_ | undefined): ShipmentStatus => (!record ? 'ready' : record.delivered_at ? 'delivered' : 'shipping');

/** Giao nhận: đơn đi lấy từ chứng từ bán đã xuất đủ hàng, hàng về lấy từ đơn mua. Không trả giá tiền. */
@Injectable()
class DeliveryService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly sales: SalesVouchersService,
  ) {}

  private async records(ids?: string[]) {
    const result = await sql<Record_>`
      SELECT sales_voucher_id, to_char(shipped_at, 'YYYY-MM-DD"T"HH24:MI') AS shipped_at, to_char(delivered_at, 'YYYY-MM-DD"T"HH24:MI') AS delivered_at, deliverer, note, confirmed_by
        FROM delivery_record ${ids ? sql`WHERE sales_voucher_id = ANY(${ids}::bigint[])` : sql``}`.execute(this.db.withoutPlugins());
    return new Map(result.rows.map((r) => [String(r.sales_voucher_id), r]));
  }

  private async vouchers(): Promise<SalesVoucher[]> {
    return (await this.sales.list({ from: '1900-01-01', to: '2999-12-31' })) as unknown as SalesVoucher[];
  }

  async shipments(): Promise<Shipment[]> {
    const [vouchers, records, partners, goods] = await Promise.all([
      this.vouchers(),
      this.records(),
      this.db.selectFrom('accountObject').select(['accountObjectId', 'objectName', 'phone']).execute(),
      this.db.selectFrom('item').select('itemId').where('itemType', 'in', [1, 2, 3]).execute(),
    ]);
    const partnerOf = new Map(partners.map((p) => [p.accountObjectId, p]));
    const goodsIds = new Set(goods.map((i) => i.itemId));
    return vouchers
      .filter(isSalesIssued)
      .map((v): Shipment => {
        const record = records.get(v.id);
        return {
          id: v.id, voucherNo: salesNumberOf(v), voucherDate: v.voucherDate, customerName: v.customerName, phone: partnerOf.get(v.customerId)?.phone ?? '',
          address: v.deliveryPlace || v.address, salesPersonName: partnerOf.get(v.salesPersonId ?? '')?.objectName ?? '', status: statusOf(record),
          deliverer: record?.deliverer ?? '', shippedAt: record?.shipped_at ?? null, deliveredAt: record?.delivered_at ?? null, note: record?.note ?? '', confirmedBy: record?.confirmed_by ?? '',
          lines: v.lines.filter((l) => goodsIds.has(l.itemId)).map((l) => ({ id: l.id, itemCode: l.itemCode, itemName: l.itemName, unit: l.unit, quantity: l.quantity, warehouseCode: l.warehouseCode })),
        };
      })
      // Chứng từ chỉ có dịch vụ thì không có gì để giao.
      .filter((s) => s.lines.length > 0)
      .sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo));
  }

  async confirm({ ids, status, at, deliverer, note }: DeliveryConfirmInput, actor: Actor) {
    const time = at.replace(' ', 'T').slice(0, 16);
    const all = new Map((await this.vouchers()).map((v) => [v.id, v]));
    await this.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('foodland:delivery'))`.execute(trx);
      const records = await this.records(ids);
      for (const id of ids) {
        const v = all.get(id);
        if (!v) throw notFound('Không tìm thấy chứng từ bán, hãy nạp lại.');
        const number = salesNumberOf(v);
        if (!isSalesIssued(v)) throw badRequest(`${number}: chưa xuất đủ hàng, hãy nạp lại.`);
        const record = records.get(id);
        const current = statusOf(record);
        const allowed = status === 'shipping' ? current === 'ready' : current !== 'delivered';
        if (!allowed) throw conflict(`${number}: trạng thái đã thay đổi, hãy nạp lại.`);
        if (record?.shipped_at && time < record.shipped_at) throw badRequest(`${number}: không được trước thời điểm bắt đầu giao.`);
        if (time.slice(0, 10) < v.voucherDate) throw badRequest(`${number}: thời điểm giao không được trước ngày chứng từ.`);
        const delivered = status === 'delivered';
        const shippedAt = delivered ? (record?.shipped_at ?? null) : time;
        const deliveredAt = delivered ? time : null;
        const savedNote = note.trim() || record?.note || null;
        const confirmedBy = delivered ? actor.user.userCode : null;
        await sql`
          INSERT INTO delivery_record (sales_voucher_id, shipped_at, delivered_at, deliverer, note, confirmed_by)
          VALUES (${id}, ${shippedAt}, ${deliveredAt}, ${deliverer}, ${savedNote}, ${confirmedBy})
          ON CONFLICT (sales_voucher_id) DO UPDATE SET shipped_at = EXCLUDED.shipped_at, delivered_at = EXCLUDED.delivered_at, deliverer = EXCLUDED.deliverer, note = EXCLUDED.note, confirmed_by = EXCLUDED.confirmed_by, updated_at = now()`.execute(trx);
        await this.audit.record(auditActorOf(actor), { object: 'Giao nhận', action: 'edit', reference: number, detail: `${delivered ? 'Giao xong' : 'Bắt đầu giao'}. Người giao: ${deliverer}.` }, trx);
      }
    });
  }

  /** Lùi một bước khi bấm nhầm; ai hủy được ghi ở Nhật ký truy cập. */
  async revert(id: string, actor: Actor) {
    const voucher = await this.sales.get(id);
    await this.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('foodland:delivery'))`.execute(trx);
      const record = (await this.records([id])).get(id);
      if (!record) throw badRequest('Chưa có lần xác nhận nào để hủy.');
      const wasDelivered = record.delivered_at !== null;
      if (wasDelivered && record.shipped_at) await sql`UPDATE delivery_record SET delivered_at = NULL, confirmed_by = NULL, updated_at = now() WHERE sales_voucher_id = ${id}`.execute(trx);
      else await sql`DELETE FROM delivery_record WHERE sales_voucher_id = ${id}`.execute(trx);
      await this.audit.record(auditActorOf(actor), { object: 'Giao nhận', action: 'edit', reference: salesNumberOf(voucher), detail: `Hủy xác nhận "${wasDelivered ? 'Giao xong' : 'Bắt đầu giao'}".` }, trx);
    });
  }

  async arrivals(): Promise<Arrival[]> {
    const ordered = await sql<Record<string, any>>`
      SELECT l.line_id, o.order_no, o.order_date, COALESCE(o.vendor_name, s.object_name) AS supplier_name, i.item_code, COALESCE(l.item_name, i.item_name) AS item_name, l.unit, l.quantity,
             COALESCE(l.expected_date, o.expected_date) AS expected_date, r.received, r.arrived_date, r.receipt_nos, r.confirmed_by
        FROM purchase_order o
        JOIN purchase_order_line l ON l.purchase_order_id = o.purchase_order_id
        JOIN item i ON i.item_id = l.item_id
        LEFT JOIN account_object s ON s.account_object_id = o.account_object_id
        LEFT JOIN LATERAL (
          SELECT SUM(pl.quantity) AS received, MAX(v.doc_date) AS arrived_date, string_agg(DISTINCT v.voucher_no, ', ') AS receipt_nos, string_agg(DISTINCT u.user_code, ', ') AS confirmed_by
            FROM purchase_voucher_line pl
            JOIN purchase_voucher v ON v.purchase_voucher_id = pl.purchase_voucher_id
            LEFT JOIN app_user u ON u.user_id = v.created_by
           WHERE pl.purchase_order_line_id = l.line_id) r ON TRUE
       WHERE o.status <> 3`.execute(this.db.withoutPlugins());
    // Mua thẳng, không lập đơn trước: hàng đã về nên vẫn hiện cho mọi người biết.
    const direct = await sql<Record<string, any>>`
      SELECT pl.line_id, v.purchase_voucher_id, v.voucher_no, v.doc_date, COALESCE(v.vendor_name, s.object_name) AS supplier_name, i.item_code, COALESCE(pl.item_name, i.item_name) AS item_name, pl.unit, pl.quantity, u.user_code
        FROM purchase_voucher v
        JOIN purchase_voucher_line pl ON pl.purchase_voucher_id = v.purchase_voucher_id
        JOIN item i ON i.item_id = pl.item_id
        LEFT JOIN account_object s ON s.account_object_id = v.account_object_id
        LEFT JOIN app_user u ON u.user_id = v.created_by
       WHERE v.is_stock_in AND pl.purchase_order_line_id IS NULL`.execute(this.db.withoutPlugins());
    // "Hôm nay" theo giờ Việt Nam.
    const today = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    const fromOrders = ordered.rows.map((r): Arrival => {
      const quantity = Number(r.quantity);
      const receivedQuantity = Number(r.received ?? 0);
      const status = receivedQuantity >= quantity ? 'done' : receivedQuantity > 0 ? 'partial' : 'waiting';
      return {
        id: String(r.line_id), orderNo: r.order_no, orderDate: r.order_date, supplierName: r.supplier_name ?? '', itemCode: r.item_code, itemName: r.item_name, unit: r.unit ?? '',
        quantity, receivedQuantity, expectedDate: r.expected_date, arrivedDate: r.arrived_date, receiptNos: r.receipt_nos ?? '', confirmedBy: r.confirmed_by ?? '', status,
        overdue: status !== 'done' && r.expected_date !== null && r.expected_date < today,
      };
    });
    const fromDirect = direct.rows.map((r): Arrival => ({
      id: `${r.purchase_voucher_id}|${r.line_id}`, orderNo: '', orderDate: null, supplierName: r.supplier_name ?? '', itemCode: r.item_code, itemName: r.item_name, unit: r.unit ?? '',
      quantity: null, receivedQuantity: Number(r.quantity), expectedDate: null, arrivedDate: r.doc_date, receiptNos: r.voucher_no ?? '', confirmedBy: r.user_code ?? '', status: 'done', overdue: false,
    }));
    // Hàng chưa về đủ lên đầu, đơn mới đặt trước; hàng đã về thì mới về trước.
    return [...fromOrders, ...fromDirect].sort((a, b) => {
      if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      if (a.status === 'done') return (b.arrivedDate ?? '').localeCompare(a.arrivedDate ?? '');
      return (b.orderDate ?? '').localeCompare(a.orderDate ?? '') || b.orderNo.localeCompare(a.orderNo);
    });
  }
}

@Controller('delivery')
@Permission('delivery')
class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}
  @Get('shipments') shipments() { return this.delivery.shipments(); }
  @Get('arrivals') arrivals() { return this.delivery.arrivals(); }
  @Post('confirm') @HttpCode(204) async confirm(@Body(new ZodPipe(confirmSchema)) b: DeliveryConfirmInput, @CurrentActor() actor: Actor) { await this.delivery.confirm(b, actor); }
  @Post(':id/revert') @HttpCode(204) async revert(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.delivery.revert(id, actor); }
}

@Module({ imports: [SalesModule], controllers: [DeliveryController], providers: [DeliveryService] })
export class DeliveryModule {}
