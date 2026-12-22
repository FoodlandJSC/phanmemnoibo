import { Injectable } from '@nestjs/common';
import { vatShare } from './stock';
import { sql } from 'kysely';
import { EXPIRY_WARNING_MONTHS, type StockDetail, type StockRow, type StockWarning } from '@foodland/shared';
import { notFound } from '@/common/errors';
import { todayIso } from '@/common/today';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';

const n = (v: unknown) => Number(v ?? 0);
const addMonths = (iso: string, months: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

const RECEIPT_TEXT: Record<number, string> = { 0: 'Tồn đầu kỳ', 1: 'Nhập mua hàng', 2: 'Nhập thành phẩm sản xuất', 3: 'Nhập hàng bán trả lại', 4: 'Chuyển kho đến', 5: 'Nhập kho khác' };

/** Truy vấn tồn kho: tồn theo mặt hàng, chi tiết một mặt hàng (lô, thẻ kho, lần mua, báo giá), danh sách lô còn hàng. */
@Injectable()
export class StockQueryService {
  constructor(@InjectDb() private readonly db: Db) {}

  private async warehouseIds(codes: string[]) {
    if (codes.length === 0) return null;
    const rows = await this.db.selectFrom('warehouse').select('warehouseId').where('warehouseCode', 'in', codes).execute();
    return rows.map((r) => r.warehouseId);
  }

  private async resolveItem(idOrCode: string) {
    const q = this.db.selectFrom('item').selectAll();
    return (/^\d+$/.test(idOrCode) ? q.where('itemId', '=', idOrCode) : q.where('itemCode', '=', idOrCode)).executeTakeFirst();
  }

  /** Tra theo mã hàng: mã có thể toàn chữ số (mã vạch) nên không được hiểu là ID. */
  async lotsByCode(code: string, warehouseCodes: string[] = []) {
    const item = await this.db.selectFrom('item').select('itemId').where('itemCode', '=', code).executeTakeFirst();
    return item ? this.lots(item.itemId, warehouseCodes) : [];
  }

  /** Lô (lớp nhập) của một mặt hàng (`null` = mọi mặt hàng) kể cả đã hết; `onlyRemaining` chỉ lấy lô còn hàng. */
  async lots(itemIdOrCode: string | null, warehouseCodes: string[] = [], opts: { onlyRemaining?: boolean } = {}) {
    const item = itemIdOrCode === null ? null : await this.resolveItem(itemIdOrCode);
    if (itemIdOrCode !== null && !item) return [];
    const wh = await this.warehouseIds(warehouseCodes);
    if (wh && wh.length === 0) return [];
    const rows = await sql<{
      id: string; item_id: string; receipt_no: string; receipt_type: number; receipt_date: string; posting_date: string; warehouse_code: string; lot_no: string | null; expiry_date: string | null;
      quantity: string; unit_cost: string; remaining: string; value: string;
      unit: string; line_quantity: string; rate: string; operator: string; amount: string; employee_id: string | null; transfer_no: string | null;
      cost_before_tax: string | null; cost_tax: string | null; cost_shipping: string | null; vat_amount: string;
    }>`
      SELECT srl.line_id::text AS id, srl.item_id::text AS item_id, COALESCE(osr.doc_no, sr.doc_no) AS receipt_no, sr.receipt_type, COALESCE(osr.doc_date, sr.doc_date) AS receipt_date, sr.posting_date, w.warehouse_code,
             srl.lot_no, srl.expiry_date, srl.main_quantity::text AS quantity, srl.main_unit_cost::text AS unit_cost,
             (srl.main_quantity - COALESCE(a.used, 0))::text AS remaining,
             (CASE WHEN srl.main_quantity = COALESCE(a.used, 0) THEN 0 ELSE srl.amount - COALESCE(a.used_amount, 0) END)::text AS value,
             srl.unit, srl.quantity::text AS line_quantity, srl.conversion_rate::text AS rate, srl.conversion_operator AS operator, srl.amount::text AS amount, sr.employee_id::text, srl.vat_amount::text AS vat_amount,
             ti.doc_no AS transfer_no,
             CASE WHEN pvl.line_id IS NOT NULL AND orl.main_quantity > 0 THEN ROUND((pvl.amount - pvl.discount_amount) / orl.main_quantity, 0)::text
                  WHEN osr.receipt_type = 0 AND orl.main_quantity > 0 THEN ROUND((orl.amount - orl.vat_amount) / orl.main_quantity, 0)::text END AS cost_before_tax,
             CASE WHEN pvl.line_id IS NOT NULL AND orl.main_quantity > 0 THEN ROUND(pvl.vat_amount / orl.main_quantity, 0)::text
                  WHEN osr.receipt_type = 0 AND orl.main_quantity > 0 THEN ROUND(orl.vat_amount / orl.main_quantity, 0)::text END AS cost_tax,
             CASE WHEN pvl.line_id IS NOT NULL AND orl.main_quantity > 0 THEN ROUND((pvl.shipping_amount + pvl.purchase_cost_amount) / orl.main_quantity, 0)::text END AS cost_shipping
      FROM stock_receipt_line srl
      JOIN stock_receipt sr ON sr.stock_receipt_id = srl.stock_receipt_id AND sr.is_posted
      JOIN warehouse w ON w.warehouse_id = srl.warehouse_id
      LEFT JOIN (SELECT stock_receipt_line_id, SUM(quantity) AS used, SUM(amount) AS used_amount FROM stock_issue_allocation GROUP BY stock_receipt_line_id) a ON a.stock_receipt_line_id = srl.line_id
      -- Lớp nhập gốc (chính nó, hoặc lần ngược qua các lần chuyển kho).
      JOIN LATERAL (
        WITH RECURSIVE up AS (
          SELECT srl.stock_receipt_id, srl.transfer_issue_line_id, srl.purchase_voucher_line_id, srl.main_quantity, srl.amount, srl.vat_amount
          UNION ALL
          SELECT p.stock_receipt_id, p.transfer_issue_line_id, p.purchase_voucher_line_id, p.main_quantity, p.amount, p.vat_amount
          FROM up JOIN stock_issue_allocation t ON t.stock_issue_line_id = up.transfer_issue_line_id
          JOIN stock_receipt_line p ON p.line_id = t.stock_receipt_line_id
        )
        SELECT * FROM up WHERE transfer_issue_line_id IS NULL LIMIT 1
      ) orl ON TRUE
      JOIN stock_receipt osr ON osr.stock_receipt_id = orl.stock_receipt_id
      LEFT JOIN purchase_voucher_line pvl ON pvl.line_id = orl.purchase_voucher_line_id
      LEFT JOIN stock_issue ti ON ti.stock_issue_id = sr.transfer_issue_id
      WHERE ${item ? sql`srl.item_id = ${item.itemId}` : sql`TRUE`}
        ${wh ? sql`AND srl.warehouse_id = ANY(${wh}::bigint[])` : sql``}
        ${opts.onlyRemaining ? sql`AND srl.main_quantity - COALESCE(a.used, 0) > 0` : sql``}
      ORDER BY sr.posting_date, srl.line_id`.execute(this.db.withoutPlugins());
    return rows.rows.map((r) => ({
      id: r.id,
      itemId: r.item_id,
      receiptNo: r.receipt_no,
      description: RECEIPT_TEXT[r.receipt_type] ?? '',
      receiptDate: r.receipt_date,
      warehouseCode: r.warehouse_code,
      lotNo: r.lot_no ?? '',
      expiryDate: r.expiry_date,
      quantity: n(r.quantity),
      unitCost: n(r.unit_cost),
      vatShare: vatShare(n(r.vat_amount), n(r.amount)),
      costBeforeTax: r.cost_before_tax === null ? null : n(r.cost_before_tax),
      costTax: r.cost_tax === null ? null : n(r.cost_tax),
      costShipping: r.cost_shipping === null ? null : n(r.cost_shipping),
      ...(r.transfer_no ? { transferNo: r.transfer_no } : {}),
      ...(r.receipt_type === 0 ? { opening: { unit: r.unit, quantity: n(r.line_quantity), rate: n(r.rate), operator: r.operator as '*' | '/', value: n(r.amount), performerId: r.employee_id ?? '' } } : {}),
      remaining: n(r.remaining),
      value: n(r.value),
    }));
  }

  async overview(warehouseCodes: string[], priceFrom: string, priceTo: string): Promise<StockRow[]> {
    const wh = await this.warehouseIds(warehouseCodes);
    if (wh && wh.length === 0) return [];
    const whSql = (col: string) => (wh ? sql`AND ${sql.ref(col)} = ANY(${wh}::bigint[])` : sql``);

    const items = await sql<{ id: string; code: string; name: string; unit: string; category_codes: string[]; min_stock: string | null; is_active: boolean; fixed: string | null; sale1: string | null }>`
      SELECT i.item_id::text AS id, i.item_code AS code, i.item_name AS name, i.main_unit AS unit, i.category_codes, i.min_stock_quantity::text AS min_stock, i.is_active,
             (SELECT price::text FROM item_price p WHERE p.item_id = i.item_id AND p.price_kind = 'SALE_FIXED' AND COALESCE(p.unit,'') = '' AND p.currency_code = 'VND' LIMIT 1) AS fixed,
             (SELECT price::text FROM item_price p WHERE p.item_id = i.item_id AND p.price_kind = 'SALE_1' AND COALESCE(p.unit,'') = '' AND p.currency_code = 'VND' LIMIT 1) AS sale1
      FROM item i WHERE i.item_type IN (1, 2) ORDER BY i.item_code`.execute(this.db.withoutPlugins());

    const layers = await sql<{ item_id: string; remaining: string; value: string; expiry: string | null }>`
      SELECT item_id::text, remaining_quantity::text AS remaining, remaining_amount::text AS value, expiry_date AS expiry FROM v_stock_layer
      WHERE (remaining_quantity <> 0 OR remaining_amount <> 0) ${whSql('warehouse_id')}`.execute(this.db.withoutPlugins());
    const pending = await sql<{ item_id: string; qty: string }>`SELECT item_id::text, SUM(pending_quantity)::text AS qty FROM v_issue_pending_allocation WHERE true ${whSql('warehouse_id')} GROUP BY item_id`.execute(this.db.withoutPlugins());
    const ordered = await sql<{ item_id: string; qty: string }>`
      SELECT sol.item_id::text, SUM(sol.quantity - sol.delivered_before - COALESCE(d.delivered, 0))::text AS qty
      FROM sales_order_line sol JOIN sales_order so ON so.sales_order_id = sol.sales_order_id AND so.status IN (0, 1)
      LEFT JOIN (SELECT sales_order_line_id, SUM(quantity) AS delivered FROM sales_voucher_line WHERE sales_order_line_id IS NOT NULL GROUP BY sales_order_line_id) d ON d.sales_order_line_id = sol.line_id
      WHERE sol.quantity > sol.delivered_before + COALESCE(d.delivered, 0) ${whSql('sol.warehouse_id')} GROUP BY sol.item_id`.execute(this.db.withoutPlugins());
    const incoming = await sql<{ item_id: string; qty: string }>`
      SELECT pol.item_id::text, SUM(pol.quantity - pol.received_before - COALESCE(r.received, 0))::text AS qty
      FROM purchase_order_line pol JOIN purchase_order po ON po.purchase_order_id = pol.purchase_order_id AND po.status IN (0, 1)
      LEFT JOIN (SELECT purchase_order_line_id, SUM(quantity) AS received FROM purchase_voucher_line WHERE purchase_order_line_id IS NOT NULL GROUP BY purchase_order_line_id) r ON r.purchase_order_line_id = pol.line_id
      WHERE pol.quantity > pol.received_before + COALESCE(r.received, 0) ${whSql('pol.warehouse_id')} GROUP BY pol.item_id`.execute(this.db.withoutPlugins());
    const last = await sql<{ item_id: string; before_tax: string; tax: string; shipping: string }>`
      SELECT DISTINCT ON (pvl.item_id) pvl.item_id::text, ROUND((pvl.amount - pvl.discount_amount) / pvl.quantity)::text AS before_tax, ROUND(pvl.vat_amount / pvl.quantity)::text AS tax,
             ROUND((pvl.shipping_amount + pvl.purchase_cost_amount) / pvl.quantity)::text AS shipping
      FROM purchase_voucher_line pvl JOIN purchase_voucher pv ON pv.purchase_voucher_id = pvl.purchase_voucher_id AND pv.business_type = 1
      JOIN item i ON i.item_id = pvl.item_id AND i.main_unit = pvl.unit
      WHERE pvl.quantity > 0
        ${wh ? sql`AND EXISTS (SELECT 1 FROM stock_receipt_line srl WHERE srl.purchase_voucher_line_id = pvl.line_id AND srl.warehouse_id = ANY(${wh}::bigint[]))` : sql``}
      ORDER BY pvl.item_id, pv.voucher_date DESC, pv.voucher_no DESC`.execute(this.db.withoutPlugins());
    const lastLot = await sql<{ item_id: string; cost: string }>`
      SELECT DISTINCT ON (item_id) item_id::text, unit_cost::text AS cost FROM v_stock_layer WHERE true ${whSql('warehouse_id')} ORDER BY item_id, doc_date DESC, stock_receipt_line_id DESC`.execute(this.db.withoutPlugins());
    const prices = await sql<{ item_id: string; lo: string; hi: string }>`
      SELECT item_id::text, MIN(price)::text AS lo, MAX(price)::text AS hi FROM (
        SELECT sil.item_id, sil.sale_unit_price AS price FROM stock_issue_line sil JOIN stock_issue si ON si.stock_issue_id = sil.stock_issue_id
          WHERE si.issue_type = 1 AND si.is_posted AND si.posting_date BETWEEN ${priceFrom} AND ${priceTo} AND sil.sale_unit_price > 0 ${whSql('sil.warehouse_id')}
        UNION ALL
        SELECT l.item_id, l.unit_price_oc FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id
          WHERE NOT v.is_issue_stock AND v.posting_date BETWEEN ${priceFrom} AND ${priceTo} AND NOT l.is_promotion AND l.unit_price_oc > 0 ${whSql('l.warehouse_id')}
      ) t GROUP BY item_id`.execute(this.db.withoutPlugins());

    const by = <T extends { item_id: string }>(rows: T[]) => {
      const map = new Map<string, T[]>();
      for (const r of rows) map.set(r.item_id, [...(map.get(r.item_id) ?? []), r]);
      return map;
    };
    const layerBy = by(layers.rows);
    const one = <T extends { item_id: string }>(rows: T[]) => new Map(rows.map((r) => [r.item_id, r]));
    const pendingBy = one(pending.rows);
    const orderedBy = one(ordered.rows);
    const incomingBy = one(incoming.rows);
    const lastBy = one(last.rows);
    const lastLotBy = one(lastLot.rows);
    const priceBy = one(prices.rows);

    const today = todayIso();
    const warnUntil = addMonths(today, EXPIRY_WARNING_MONTHS);
    return items.rows
      .map((item): StockRow => {
        const own = layerBy.get(item.id) ?? [];
        const waiting = n(pendingBy.get(item.id)?.qty);
        const quantity = Math.round((own.reduce((s, l) => s + n(l.remaining), 0) - waiting) * 10000) / 10000;
        const expiries = own.filter((l) => n(l.remaining) > 0 && l.expiry).map((l) => l.expiry as string).sort();
        const minStock = n(item.min_stock);
        const orderedQuantity = n(orderedBy.get(item.id)?.qty);
        const p = lastBy.get(item.id);
        const warnings: StockWarning[] = [];
        if (quantity === 0) warnings.push('out');
        if (quantity < 0) warnings.push('negative');
        if (waiting > 0) warnings.push('waiting');
        if (minStock > 0 && quantity < minStock) warnings.push('belowMin');
        if (expiries.some((d) => d < today)) warnings.push('expired');
        if (expiries.some((d) => d >= today && d <= warnUntil)) warnings.push('expiring');
        const price = priceBy.get(item.id);
        return {
          id: item.id,
          code: item.code,
          name: item.name,
          unit: item.unit,
          categoryCodes: item.category_codes ?? [],
          quantity,
          waitingQuantity: waiting,
          orderedQuantity,
          availableQuantity: quantity - orderedQuantity,
          incomingQuantity: n(incomingBy.get(item.id)?.qty),
          nearestExpiry: expiries[0] ?? null,
          value: own.reduce((s, l) => s + n(l.value), 0),
          minStock,
          costBeforeTax: p ? n(p.before_tax) : null,
          costTax: p ? n(p.tax) : null,
          costShipping: p ? n(p.shipping) : null,
          cost: p ? n(p.before_tax) + n(p.tax) + n(p.shipping) : lastLotBy.has(item.id) ? n(lastLotBy.get(item.id)!.cost) : null,
          fixedSalePrice: n(item.fixed),
          salePrice1: n(item.sale1),
          minSalePrice: price ? n(price.lo) : null,
          maxSalePrice: price ? n(price.hi) : null,
          warnings,
        };
      })
      .filter((row) => row.quantity !== 0 || items.rows.some((i) => i.id === row.id && i.is_active));
  }

  /** `owner`: tổ bán chỉ thấy lịch sử báo giá, bán, đơn đặt của chính mình. */
  async detail(itemId: string, warehouseCodes: string[], owner: string | null = null): Promise<StockDetail> {
    const item = await this.resolveItem(itemId);
    if (!item) throw notFound('Không tìm thấy mặt hàng.');
    const wh = await this.warehouseIds(warehouseCodes);
    const lots = await this.lots(item.itemId, warehouseCodes);

    const waiting = await sql<{ code: string; name: string; id: string; qty: string }>`
      SELECT w.warehouse_code AS code, w.warehouse_name AS name, w.warehouse_id::text AS id, SUM(p.pending_quantity)::text AS qty
      FROM v_issue_pending_allocation p JOIN warehouse w ON w.warehouse_id = p.warehouse_id
      WHERE p.item_id = ${item.itemId} ${wh ? sql`AND p.warehouse_id = ANY(${wh}::bigint[])` : sql``} GROUP BY w.warehouse_code, w.warehouse_name, w.warehouse_id`.execute(this.db.withoutPlugins());
    const names = await this.db.selectFrom('warehouse').select(['warehouseId', 'warehouseCode', 'warehouseName']).execute();
    const warehouses = names
      .filter((w) => !warehouseCodes.length || warehouseCodes.includes(w.warehouseCode))
      .map((w) => {
        const own = lots.filter((l) => l.warehouseCode === w.warehouseCode);
        const waitingQty = n(waiting.rows.find((x) => x.code === w.warehouseCode)?.qty);
        return { id: w.warehouseId, warehouseCode: w.warehouseCode, warehouseName: w.warehouseName, quantity: own.reduce((s, l) => s + l.remaining, 0) - waitingQty, waitingQuantity: waitingQty, value: own.reduce((s, l) => s + l.value, 0) };
      })
      .filter((w) => w.quantity !== 0 || w.waitingQuantity !== 0 || w.value !== 0);

    const ledger = await sql<{ ref_type: string; ref_line_id: string; posting_date: string; doc_no: string; warehouse_code: string; in_q: string; out_q: string; doc_kind: number; object_name: string | null }>`
      SELECT l.ref_type, l.ref_line_id::text, l.posting_date, l.doc_no, w.warehouse_code, l.in_quantity::text AS in_q, l.out_quantity::text AS out_q, l.doc_kind,
             COALESCE(sr.object_name, si.object_name) AS object_name
      FROM v_inventory_ledger l JOIN warehouse w ON w.warehouse_id = l.warehouse_id
      LEFT JOIN stock_receipt sr ON l.ref_type = 'STOCK_RECEIPT' AND sr.stock_receipt_id = l.ref_id
      LEFT JOIN stock_issue si ON l.ref_type = 'STOCK_ISSUE' AND si.stock_issue_id = l.ref_id
      WHERE l.item_id = ${item.itemId} ${wh ? sql`AND l.warehouse_id = ANY(${wh}::bigint[])` : sql``}`.execute(this.db.withoutPlugins());
    const showTransfers = warehouseCodes.length > 0;
    const issueText = (kind: number, who: string | null) =>
      kind === 3 ? 'Chuyển kho đi' : kind === 5 ? `Trả lại hàng mua ${who ?? ''}`.trim() : kind === 4 ? `Xuất kho khác ${who ?? ''}`.trim() : kind === 2 ? 'Xuất sản xuất' : `Xuất bán ${who ?? ''}`.trim();
    let balance = 0;
    const movements = ledger.rows
      .filter((r) => showTransfers || !((r.ref_type === 'STOCK_RECEIPT' && r.doc_kind === 4) || (r.ref_type === 'STOCK_ISSUE' && r.doc_kind === 3)))
      .map((r) => ({ id: `${r.ref_type}:${r.ref_line_id}`, date: r.posting_date, docNo: r.doc_no, description: r.ref_type === 'STOCK_RECEIPT' ? (RECEIPT_TEXT[r.doc_kind] ?? '') : issueText(r.doc_kind, r.object_name), warehouseCode: r.warehouse_code, inQuantity: n(r.in_q), outQuantity: n(r.out_q) }))
      .sort((a, b) => a.date.localeCompare(b.date) || b.inQuantity - a.inQuantity)
      .map((m) => ({ ...m, balance: (balance += m.inQuantity - m.outQuantity) }));

    const purchases = await sql<{ id: string; date: string; doc_no: string; supplier: string | null; qty: string; amount: string; before_tax: string; tax: string; shipping: string }>`
      SELECT pvl.line_id::text AS id, pv.voucher_date AS date, pv.voucher_no AS doc_no, pv.vendor_name AS supplier, pvl.quantity::text AS qty,
             (pvl.value_amount + pvl.shipping_amount + pvl.purchase_cost_amount)::text AS amount,
             ROUND((pvl.amount - pvl.discount_amount) / pvl.quantity)::text AS before_tax, ROUND(pvl.vat_amount / pvl.quantity)::text AS tax,
             ROUND((pvl.shipping_amount + pvl.purchase_cost_amount) / pvl.quantity)::text AS shipping
      FROM purchase_voucher_line pvl JOIN purchase_voucher pv ON pv.purchase_voucher_id = pvl.purchase_voucher_id AND pv.business_type = 1
      WHERE pvl.item_id = ${item.itemId} AND pvl.unit = ${item.mainUnit} AND pvl.quantity > 0
        ${wh ? sql`AND EXISTS (SELECT 1 FROM stock_receipt_line srl WHERE srl.purchase_voucher_line_id = pvl.line_id AND srl.warehouse_id = ANY(${wh}::bigint[]))` : sql``}
      ORDER BY pv.voucher_date DESC, pv.voucher_no DESC`.execute(this.db.withoutPlugins());
    const quotes = await sql<{ id: string; date: string; no: string; customer: string | null; unit: string; price: string; valid: string | null }>`
      SELECT q.quotation_id::text || '|' || l.line_id::text AS id, q.quotation_date AS date, q.quotation_no AS no, q.customer_name AS customer, l.unit, l.unit_price_oc::text AS price, q.valid_until AS valid
      FROM quotation_line l JOIN quotation q ON q.quotation_id = l.quotation_id WHERE l.item_id = ${item.itemId} AND NOT l.is_promotion ${owner ? sql`AND q.created_by = ${owner}` : sql``}
      ORDER BY q.quotation_date DESC, q.quotation_no DESC`.execute(this.db.withoutPlugins());
    const sales = await sql<{ id: string; date: string; doc_no: string; customer: string | null; qty: string; price: string }>`
      SELECT sil.line_id::text AS id, si.posting_date AS date, si.doc_no, si.object_name AS customer, sil.main_quantity::text AS qty, COALESCE(sil.sale_unit_price, 0)::text AS price
      FROM stock_issue_line sil JOIN stock_issue si ON si.stock_issue_id = sil.stock_issue_id
      WHERE si.issue_type = 1 AND sil.item_id = ${item.itemId} ${wh ? sql`AND sil.warehouse_id = ANY(${wh}::bigint[])` : sql``}
        ${owner ? sql`AND EXISTS (SELECT 1 FROM sales_voucher v WHERE v.sales_voucher_id = si.sales_voucher_id AND v.created_by = ${owner})` : sql``}
      ORDER BY si.posting_date DESC`.execute(this.db.withoutPlugins());
    const incoming = await sql<{ id: string; no: string; date: string; supplier: string | null; qty: string }>`
      SELECT pol.line_id::text AS id, po.order_no AS no, po.order_date AS date, po.vendor_name AS supplier, (pol.quantity - pol.received_before - COALESCE(r.received, 0))::text AS qty
      FROM purchase_order_line pol JOIN purchase_order po ON po.purchase_order_id = pol.purchase_order_id AND po.status IN (0, 1)
      LEFT JOIN (SELECT purchase_order_line_id, SUM(quantity) AS received FROM purchase_voucher_line WHERE purchase_order_line_id IS NOT NULL GROUP BY purchase_order_line_id) r ON r.purchase_order_line_id = pol.line_id
      WHERE pol.item_id = ${item.itemId} AND pol.quantity > pol.received_before + COALESCE(r.received, 0) ${wh ? sql`AND pol.warehouse_id = ANY(${wh}::bigint[])` : sql``}`.execute(this.db.withoutPlugins());
    const customerOrders = await sql<{ id: string; no: string; date: string; customer: string | null; qty: string }>`
      SELECT sol.line_id::text AS id, so.order_no AS no, so.order_date AS date, so.customer_name AS customer, (sol.quantity - sol.delivered_before - COALESCE(d.delivered, 0))::text AS qty
      FROM sales_order_line sol JOIN sales_order so ON so.sales_order_id = sol.sales_order_id AND so.status IN (0, 1)
      LEFT JOIN (SELECT sales_order_line_id, SUM(quantity) AS delivered FROM sales_voucher_line WHERE sales_order_line_id IS NOT NULL GROUP BY sales_order_line_id) d ON d.sales_order_line_id = sol.line_id
      WHERE sol.item_id = ${item.itemId} ${owner ? sql`AND so.created_by = ${owner}` : sql``} AND sol.quantity > sol.delivered_before + COALESCE(d.delivered, 0) ${wh ? sql`AND sol.warehouse_id = ANY(${wh}::bigint[])` : sql``}`.execute(this.db.withoutPlugins());

    return {
      purchases: purchases.rows.map((r) => ({ id: r.id, date: r.date, docNo: r.doc_no, supplierName: r.supplier ?? '', quantity: n(r.qty), amount: n(r.amount), costBeforeTax: n(r.before_tax), costTax: n(r.tax), costShipping: n(r.shipping), cost: n(r.before_tax) + n(r.tax) + n(r.shipping) })),
      quotes: quotes.rows.map((r) => ({ id: r.id, date: r.date, quoteNo: r.no, customerName: r.customer ?? '', unit: r.unit, price: n(r.price), validUntil: r.valid })),
      warehouses,
      lots: lots.filter((l) => l.remaining !== 0 || l.value !== 0).sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') || a.receiptDate.localeCompare(b.receiptDate)),
      movements,
      sales: sales.rows.map((r) => ({ id: r.id, date: r.date, docNo: r.doc_no, customerName: r.customer ?? '', quantity: n(r.qty), salePrice: n(r.price), amount: n(r.qty) * n(r.price) })),
      pending: [
        ...incoming.rows.map((r) => ({ id: r.id, kind: 'incoming' as const, orderNo: r.no, orderDate: r.date, partnerName: r.supplier ?? '', quantity: n(r.qty) })),
        ...customerOrders.rows.map((r) => ({ id: r.id, kind: 'customer' as const, orderNo: r.no, orderDate: r.date, partnerName: r.customer ?? '', quantity: n(r.qty) })),
      ],
    } as StockDetail;
  }
}
