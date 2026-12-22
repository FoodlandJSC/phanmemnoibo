import { Body, Controller, Get, HttpCode, Injectable, Module, Param, Post } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import { isSalesIssued, normalizeVi, salesNumberOf, type Arrival, type DeliveryConfirmInput, type DriverLocation, type DriverLocationInput, type SalesVoucher, type Shipment, type ShipmentGeoRequest, type ShipmentGeoResponse, type ShipmentStatus } from '@foodland/shared';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import { isDriverOnly, ownDocsOf } from '@/common/ownership';
import { ZodPipe } from '@/common/zod.pipe';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { SalesModule } from '../sales/sales.module';
import { SalesVouchersService } from '../sales/sales-vouchers.service';
import { GeocodeService } from './geocode.service';

const confirmSchema = z
  .object({
    ids: z.array(z.string().regex(/^\d+$/)).min(1, 'Chọn chứng từ cần giao.'),
    status: z.enum(['ready', 'shipping', 'delivered']),
    at: z.string().regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/, 'Thời điểm không đúng định dạng.'),
    deliverer: z.string().trim().max(255).default(''),
    vehicle: z.enum(['motorbike', 'car']).optional(),
    note: z.string().trim().max(500).default(''),
  })
  .refine((v) => v.status === 'ready' || v.deliverer !== '', { message: 'Nhập người giao.', path: ['deliverer'] });

const geoSchema = z.object({ items: z.array(z.object({ id: z.string().regex(/^\d+$/), address: z.string().max(500) })).max(400) });
const locationSchema = z.object({ vehicle: z.enum(['motorbike', 'car']).optional(), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), accuracy: z.number().min(0).max(100_000).nullable().default(null) });

interface Record_ {
  sales_voucher_id: string;
  shipped_at: string | null;
  delivered_at: string | null;
  deliverer: string;
  vehicle: string | null;
  note: string | null;
  confirmed_by: string | null;
  picked_at: string | null;
  picked_by: string | null;
}

/** Chưa có dòng xác nhận nào là "Chờ xuất kho"; có dòng mà chưa lên xe là kho đã lấy hàng, đang "Chờ giao". */
const statusOf = (record: Record_ | undefined): ShipmentStatus => (!record ? 'pending' : record.delivered_at ? 'delivered' : record.shipped_at ? 'shipping' : 'ready');

/** Giao nhận: đơn đi lấy từ chứng từ bán đã xuất đủ hàng, hàng về lấy từ đơn mua. Không trả giá tiền. */
@Injectable()
class DeliveryService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly sales: SalesVouchersService,
    private readonly geocode: GeocodeService,
  ) {}

  /** Tọa độ các đơn để ghim lên bản đồ; địa chỉ chưa tra thì xếp hàng tra nền và báo còn bao nhiêu đơn đang tra. */
  async geo({ items }: ShipmentGeoRequest): Promise<ShipmentGeoResponse> {
    const results = await this.geocode.resolveMany(new Map(items.map((i) => [i.id, i.address])));
    const points: ShipmentGeoResponse['points'] = {};
    let pending = 0;
    for (const [id, r] of results) {
      if (r.state === 'ok') points[id] = r.point;
      else if (r.state === 'pending') pending++;
    }
    return { points, pending, disabled: !this.geocode.enabled };
  }

  async saveLocation(input: DriverLocationInput, actor: Actor) {
    await sql`
      INSERT INTO driver_location (user_id, latitude, longitude, accuracy, vehicle, recorded_at) VALUES (${actor.user.id}, ${input.latitude}, ${input.longitude}, ${input.accuracy}, COALESCE(${input.vehicle ?? null}::varchar, 'motorbike'), now())
      ON CONFLICT (user_id) DO UPDATE SET latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude, accuracy = EXCLUDED.accuracy, vehicle = COALESCE(${input.vehicle ?? null}::varchar, driver_location.vehicle), recorded_at = now()`.execute(this.db.withoutPlugins());
  }

  /** Tên người giao của tài khoản: nhân viên gắn với tài khoản, không có thì tên tài khoản (trùng cột "Người giao" trên đơn). */
  async nameOf(actor: Actor): Promise<string> {
    const row = await sql<{ name: string }>`
      SELECT COALESCE(o.object_name, u.full_name) AS name
        FROM app_user u LEFT JOIN account_object o ON o.account_object_id = u.employee_id
       WHERE u.user_id = ${actor.user.id}`.execute(this.db.withoutPlugins());
    return row.rows[0]?.name ?? actor.user.fullName;
  }

  /** Tài khoản Vận chuyển: chỉ đơn đang giao hoặc đã giao có người giao trùng tên mình. */
  async shipmentsOf(actor: Actor): Promise<Shipment[]> {
    const all = await this.shipments(ownDocsOf(actor));
    if (!isDriverOnly(actor)) return all;
    const mine = normalizeVi(await this.nameOf(actor));
    return all.filter((s) => (s.status === 'shipping' || s.status === 'delivered') && normalizeVi(s.deliverer) === mine);
  }

  /** Tài khoản Vận chuyển chỉ được bấm "Giao xong" đơn đang giao của chính mình. */
  async confirmAsDriver(input: DeliveryConfirmInput, actor: Actor) {
    if (input.status !== 'delivered') throw forbidden('Tài khoản vận chuyển chỉ được xác nhận giao xong.');
    const mine = normalizeVi(await this.nameOf(actor));
    const records = await this.records(input.ids);
    for (const id of input.ids) {
      const record = records.get(id);
      if (!record || statusOf(record) !== 'shipping' || normalizeVi(record.deliverer) !== mine) throw forbidden('Đơn này không được gán cho bạn hoặc không ở trạng thái đang giao.');
    }
    for (const id of input.ids) await this.confirm({ ...input, ids: [id], deliverer: records.get(id)!.deliverer }, actor);
  }

  /** Vị trí mới nhất của những người đã bật chia sẻ trong 12 giờ qua (`onlyUser`: chỉ của một tài khoản). */
  async drivers(onlyUser: string | null = null): Promise<DriverLocation[]> {
    const rows = await sql<Record<string, any>>`
      SELECT u.user_id::text AS user_id, COALESCE(o.object_name, u.full_name) AS name, l.latitude, l.longitude, l.accuracy, l.vehicle,
             to_char(l.recorded_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD"T"HH24:MI:SS') AS recorded_at
        FROM driver_location l
        JOIN app_user u ON u.user_id = l.user_id
        LEFT JOIN account_object o ON o.account_object_id = u.employee_id
       WHERE l.recorded_at > now() - interval '12 hours' ${onlyUser ? sql`AND l.user_id = ${onlyUser}` : sql``}
       ORDER BY l.recorded_at DESC`.execute(this.db.withoutPlugins());
    return rows.rows.map((r) => ({ userId: r.user_id, name: r.name, latitude: Number(r.latitude), longitude: Number(r.longitude), accuracy: r.accuracy === null ? null : Number(r.accuracy), vehicle: r.vehicle === 'car' ? 'car' : 'motorbike', recordedAt: r.recorded_at }));
  }

  private async records(ids?: string[]) {
    const result = await sql<Record_>`
      SELECT sales_voucher_id, to_char(shipped_at, 'YYYY-MM-DD"T"HH24:MI') AS shipped_at, to_char(delivered_at, 'YYYY-MM-DD"T"HH24:MI') AS delivered_at, deliverer, vehicle, note, confirmed_by,
             to_char(picked_at, 'YYYY-MM-DD"T"HH24:MI') AS picked_at, picked_by
        FROM delivery_record ${ids ? sql`WHERE sales_voucher_id = ANY(${ids}::bigint[])` : sql``}`.execute(this.db.withoutPlugins());
    return new Map(result.rows.map((r) => [String(r.sales_voucher_id), r]));
  }

  private async vouchers(owner: string | null): Promise<SalesVoucher[]> {
    return (await this.sales.list({ from: '1900-01-01', to: '2999-12-31' }, owner)) as unknown as SalesVoucher[];
  }

  async shipments(owner: string | null = null): Promise<Shipment[]> {
    const [vouchers, records, partners, goods] = await Promise.all([
      this.vouchers(owner),
      this.records(),
      this.db.selectFrom('accountObject').select(['accountObjectId', 'objectName', 'phone']).execute(),
      this.db.selectFrom('item').select('itemId').where('itemType', 'in', [1, 2, 3]).execute(),
    ]);
    const partnerOf = new Map(partners.map((p) => [p.accountObjectId, p]));
    const goodsIds = new Set(goods.map((i) => i.itemId));
    return vouchers
      .map((v): Shipment => {
        const record = records.get(v.id);
        return {
          id: v.id, voucherNo: salesNumberOf(v), voucherDate: v.voucherDate, customerName: v.customerName, phone: partnerOf.get(v.customerId)?.phone ?? '',
          address: v.deliveryPlace || v.address, salesPersonName: partnerOf.get(v.salesPersonId ?? '')?.objectName ?? '', status: statusOf(record), issued: isSalesIssued(v), pickedAt: record?.picked_at ?? null, pickedBy: record?.picked_by ?? '',
          deliverer: record?.deliverer ?? '', vehicle: record?.vehicle === 'car' ? 'car' : record?.vehicle === 'motorbike' ? 'motorbike' : null, shippedAt: record?.shipped_at ?? null, deliveredAt: record?.delivered_at ?? null, note: record?.note ?? '', confirmedBy: record?.confirmed_by ?? '',
          lines: v.lines.filter((l) => goodsIds.has(l.itemId)).map((l) => ({ id: l.id, itemCode: l.itemCode, itemName: l.itemName, unit: l.unit, quantity: l.quantity, warehouseCode: l.warehouseCode, waiting: l.waiting })),
        };
      })
      // Chứng từ chỉ có dịch vụ thì không có gì để giao.
      .filter((s) => s.lines.length > 0)
      .sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo));
  }

  async confirm({ ids, status, at, deliverer, vehicle, note }: DeliveryConfirmInput, actor: Actor) {
    const time = at.replace(' ', 'T').slice(0, 16);
    const all = new Map((await this.vouchers(ownDocsOf(actor))).map((v) => [v.id, v]));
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
        // Đi lần lượt: chờ xuất kho → (kho lấy hàng) chờ giao → đang giao → đã giao; giao xong được bấm thẳng từ chờ giao.
        const allowed = status === 'ready' ? current === 'pending' : status === 'shipping' ? current === 'ready' : current === 'ready' || current === 'shipping';
        if (!allowed) throw conflict(`${number}: trạng thái đã thay đổi, hãy nạp lại.`);
        if (record?.picked_at && time < record.picked_at) throw badRequest(`${number}: không được trước thời điểm kho lấy hàng.`);
        if (record?.shipped_at && time < record.shipped_at) throw badRequest(`${number}: không được trước thời điểm bắt đầu giao.`);
        if (time.slice(0, 10) < v.voucherDate) throw badRequest(`${number}: thời điểm xác nhận không được trước ngày chứng từ.`);
        const savedNote = note.trim() || record?.note || null;
        if (status === 'ready') {
          await sql`
            INSERT INTO delivery_record (sales_voucher_id, picked_at, picked_by, deliverer, note)
            VALUES (${id}, ${time}, ${actor.user.userCode}, '', ${savedNote})`.execute(trx);
        } else {
          const delivered = status === 'delivered';
          const shippedAt = delivered ? (record?.shipped_at ?? null) : time;
          const deliveredAt = delivered ? time : null;
          const confirmedBy = delivered ? actor.user.userCode : null;
          // Phương tiện chọn lúc bắt đầu giao; bấm giao xong thì giữ nguyên.
          const startVehicle = delivered ? null : (vehicle ?? 'motorbike');
          await sql`
            UPDATE delivery_record SET shipped_at = ${shippedAt}, delivered_at = ${deliveredAt}, deliverer = ${deliverer}, vehicle = COALESCE(${startVehicle}::varchar, vehicle), note = ${savedNote}, confirmed_by = ${confirmedBy}, updated_at = now()
             WHERE sales_voucher_id = ${id}`.execute(trx);
        }
        const what = status === 'ready' ? 'Kho đã lấy hàng' : status === 'delivered' ? 'Giao xong' : 'Bắt đầu giao';
        await this.audit.record(auditActorOf(actor), { object: 'Giao nhận', action: 'edit', reference: number, detail: status === 'ready' ? `${what}.` : status === 'shipping' ? `${what}. Người giao: ${deliverer}, ${(vehicle ?? 'motorbike') === 'car' ? 'ô tô' : 'xe máy'}.` : `${what}. Người giao: ${deliverer}.` }, trx);
      }
    });
  }

  /** Lùi một bước khi bấm nhầm; ai hủy được ghi ở Nhật ký truy cập. */
  async revert(id: string, actor: Actor) {
    const voucher = await this.sales.get(id, ownDocsOf(actor));
    await this.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(hashtext('foodland:delivery'))`.execute(trx);
      const record = (await this.records([id])).get(id);
      if (!record) throw badRequest('Chưa có lần xác nhận nào để hủy.');
      // Lùi đúng một bước: đang giao → chờ giao, chờ giao → chờ xuất kho. Đã giao xong thì không lùi.
      const step = statusOf(record);
      // [XÁC NHẬN] 21/12/2026: giao xong là chốt, không hủy xác nhận được nữa.
      if (step === 'delivered') throw conflict('Đơn đã giao xong, không hủy xác nhận được.');
      if (step === 'shipping') await sql`UPDATE delivery_record SET shipped_at = NULL, deliverer = '', vehicle = NULL, updated_at = now() WHERE sales_voucher_id = ${id}`.execute(trx);
      else await sql`DELETE FROM delivery_record WHERE sales_voucher_id = ${id}`.execute(trx);
      const undone = step === 'shipping' ? 'Bắt đầu giao' : 'Kho đã lấy hàng';
      await this.audit.record(auditActorOf(actor), { object: 'Giao nhận', action: 'edit', reference: salesNumberOf(voucher), detail: `Hủy xác nhận "${undone}".` }, trx);
    });
  }

  async arrivals(): Promise<Arrival[]> {
    const ordered = await sql<Record<string, any>>`
      SELECT l.line_id, o.order_no, o.order_date, COALESCE(o.vendor_name, s.object_name) AS supplier_name, i.item_code, COALESCE(l.item_name, i.item_name) AS item_name, l.unit, l.quantity,
             COALESCE(l.expected_date, o.expected_date) AS expected_date, l.received_before + COALESCE(r.received, 0) AS received, r.arrived_date, r.receipt_nos, r.confirmed_by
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
  // Bốn đường dưới đây là phần trang Người giao dùng: vai trò Vận chuyển (quyền `driver`) cũng gọi được, service lọc theo người giao.
  constructor(private readonly delivery: DeliveryService) {}
  @Get('shipments') @Permission(['delivery', 'driver']) shipments(@CurrentActor() actor: Actor) { return this.delivery.shipmentsOf(actor); }
  @Get('arrivals') arrivals() { return this.delivery.arrivals(); }
  @Post('confirm') @HttpCode(204) @Permission(['delivery', 'driver']) async confirm(@Body(new ZodPipe(confirmSchema)) b: DeliveryConfirmInput, @CurrentActor() actor: Actor) { await (isDriverOnly(actor) ? this.delivery.confirmAsDriver(b, actor) : this.delivery.confirm(b, actor)); }
  @Post('geo') @HttpCode(200) @Permission('delivery', 'view') geo(@Body(new ZodPipe(geoSchema)) b: ShipmentGeoRequest) { return this.delivery.geo(b); }
  @Get('drivers') @Permission(['delivery', 'driver']) drivers(@CurrentActor() actor: Actor) { return this.delivery.drivers(isDriverOnly(actor) ? actor.user.id : null); }
  @Post('location') @HttpCode(204) @Permission(['delivery', 'driver']) async location(@Body(new ZodPipe(locationSchema)) b: DriverLocationInput, @CurrentActor() actor: Actor) { await this.delivery.saveLocation(b, actor); }
  @Post(':id/revert') @HttpCode(204) async revert(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.delivery.revert(id, actor); }
}

@Module({ imports: [SalesModule], controllers: [DeliveryController], providers: [DeliveryService, GeocodeService] })
export class DeliveryModule {}
