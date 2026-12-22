import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { levelOf } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, forbidden, notFound } from '@/common/errors';
import { isReferenced } from '@/common/references';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';

type Trx = Transaction<DB>;

const money = (label: string, max = 1e15) => z.number({ error: `${label} phải là số.` }).min(0, `${label} không được âm.`).max(max).default(0);
const percent = (label: string) => z.number({ error: `${label} phải là số.` }).min(0, `${label} không được âm.`).max(100, `${label} tối đa 100%.`).default(0);
const text = (max = 255) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).default('');

export const itemSchema = z.object({
  code: z.string().trim().min(1, 'Nhập mã vật tư.').max(50, 'Mã vật tư tối đa 50 ký tự.'),
  name: z.string().trim().min(1, 'Nhập tên vật tư.').max(255),
  type: z.enum(['goods', 'product', 'service', 'description']).default('goods'),
  categoryCodes: z.array(z.string().trim().min(1).max(50)).default([]),
  description: text(1000),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính chính.').max(50),
  warrantyPeriod: text(100),
  minStock: money('Tồn tối thiểu', 1e12),
  origin: text(255),
  purchaseDescription: text(500),
  saleDescription: text(500),
  warehouseCode: z.string().trim().max(50).nullable().default(null),
  inventoryAccount: text(20),
  revenueAccount: text(20),
  discountAccount: text(20),
  allowanceAccount: text(20),
  returnAccount: text(20),
  expenseAccount: text(20),
  purchaseDiscountRate: percent('Tỷ lệ chiết khấu mua hàng'),
  purchasePrice: money('Đơn giá mua'),
  otherPurchasePrices: z.array(z.object({ id: z.string().optional(), currencyCode: z.string().regex(/^[A-Z]{3}$/, 'Loại tiền không hợp lệ.'), unit: text(50), price: money('Đơn giá mua') })).default([]),
  salePrice1: money('Đơn giá bán 1'),
  salePrice2: money('Đơn giá bán 2'),
  salePrice3: money('Đơn giá bán 3'),
  fixedSalePrice: money('Giá bán cố định'),
  priceIncludesTax: z.boolean().default(false),
  vatRate: z.number().min(0).max(100).nullable().default(null),
  importTaxRate: percent('Thuế nhập khẩu'),
  exportTaxRate: percent('Thuế xuất khẩu'),
  exciseGroup: text(255),
  hasDiscount: z.boolean().default(false),
  discountTiers: z.array(z.object({ id: z.string().optional(), fromQuantity: z.number().min(0).nullable(), toQuantity: z.number().min(0).nullable(), rate: z.number().min(0).max(100).nullable() })).default([]),
  unitConversions: z
    .array(
      z.object({
        id: z.string().optional(),
        unit: z.string().trim().min(1, 'Chọn đơn vị chuyển đổi.').max(50),
        rate: z.number().nullable(),
        operator: z.enum(['*', '/']).default('*'),
        salePrice1: money('Đơn giá bán 1').default(0),
        salePrice2: money('Đơn giá bán 2').default(0),
        salePrice3: money('Đơn giá bán 3').default(0),
        fixedSalePrice: money('Giá bán cố định').default(0),
      }),
    )
    .default([]),
  trackSpec: z.boolean().default(false),
  specCodes: z.array(z.object({ index: z.number().int(), enabled: z.boolean(), label: text(100), allowDuplicate: z.boolean() })).default([]),
  features: text(2000),
  /** Không gửi (`undefined`) = giữ ảnh đang có; '' = xóa ảnh. Danh sách không kèm ảnh. */
  image: z.string().max(400_000, 'Ảnh quá lớn (tối đa khoảng 300KB).').optional(),
  isActive: z.boolean().default(true),
});
export type ItemInput = z.infer<typeof itemSchema>;

const TYPE_TO_NUM = { goods: 1, product: 2, service: 4, description: 5 } as const;
const NUM_TO_TYPE: Record<number, ItemInput['type']> = { 1: 'goods', 2: 'product', 3: 'goods', 4: 'service', 5: 'description' };
const PROFILE_KEYS = ['description', 'warrantyPeriod', 'origin', 'purchaseDescription', 'saleDescription', 'priceIncludesTax', 'exciseGroup', 'hasDiscount', 'features'] as const;

const LABELS: Record<string, string> = {
  code: 'Mã', name: 'Tên', type: 'Tính chất', unit: 'ĐVT chính', categoryCodes: 'Nhóm', warehouseCode: 'Kho ngầm định', salePrice1: 'Đơn giá bán 1',
  salePrice2: 'Đơn giá bán 2', salePrice3: 'Đơn giá bán 3', fixedSalePrice: 'Giá bán cố định', purchasePrice: 'Đơn giá mua cố định', vatRate: 'Thuế GTGT (%)',
  minStock: 'Tồn tối thiểu', isActive: 'Trạng thái',
};

@Injectable()
export class ItemsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  can(actor: Actor) {
    if (levelOf(actor.role, 'items') !== 'full') throw forbidden();
  }

  /** Dựng dữ liệu FE từ hàng item, bảng giá và đơn vị chuyển đổi. Ảnh không đọc ở đây (xem `image`): hàng nghìn ảnh làm danh sách rất nặng. */
  private async load(db: Db | Trx, ids?: string[]) {
    let query = db.selectFrom('item').leftJoin('warehouse', 'warehouse.warehouseId', 'item.defaultWarehouseId').select([
      'item.itemId', 'item.itemCode', 'item.itemName', 'item.itemType', 'item.mainUnit', 'item.categoryCodes', 'item.minStockQuantity', 'item.profile',
      'item.inventoryAccount', 'item.revenueAccount', 'item.discountAccount', 'item.salesAllowanceAccount', 'item.salesReturnAccount', 'item.expenseAccount',
      'item.purchaseDiscountRate', 'item.vatRate', 'item.importTaxRate', 'item.exportTaxRate', 'item.discountTiers', 'item.trackSpec', 'item.specCodes', 'item.isActive',
      'warehouse.warehouseCode as warehouseCode', sql<boolean>`item.image_data IS NOT NULL`.as('hasImage'),
    ]);
    if (ids) query = query.where('item.itemId', 'in', ids);
    const items = await query.orderBy('item.itemCode').execute();
    if (items.length === 0) return [];
    const itemIds = items.map((i) => i.itemId);
    const [prices, conversions] = await Promise.all([
      db.selectFrom('itemPrice').selectAll().where('itemId', 'in', itemIds).orderBy('itemPriceId').execute(),
      db.selectFrom('itemUnitConversion').selectAll().where('itemId', 'in', itemIds).execute(),
    ]);
    // Gom theo vật tư một lần: dò cả bảng giá cho từng vật tư rất chậm khi có hàng chục nghìn dòng.
    const byItem = <T extends { itemId: string }>(rows: T[]) => {
      const map = new Map<string, T[]>();
      for (const row of rows) {
        const group = map.get(row.itemId);
        if (group) group.push(row);
        else map.set(row.itemId, [row]);
      }
      return map;
    };
    const pricesOf = byItem(prices);
    const conversionsOf = byItem(conversions);
    return items.map((item) => {
      const own = pricesOf.get(item.itemId) ?? [];
      const main = (kind: string) => own.find((p) => p.priceKind === kind && !p.unit && p.currencyCode === 'VND')?.price ?? 0;
      const profile = (item.profile ?? {}) as Record<string, unknown>;
      const s = (key: string) => (typeof profile[key] === 'string' ? (profile[key] as string) : '');
      return {
        id: item.itemId,
        code: item.itemCode,
        name: item.itemName,
        type: NUM_TO_TYPE[item.itemType] ?? 'goods',
        categoryCodes: item.categoryCodes,
        description: s('description'),
        unit: item.mainUnit,
        warrantyPeriod: s('warrantyPeriod'),
        minStock: item.minStockQuantity ?? 0,
        origin: s('origin'),
        purchaseDescription: s('purchaseDescription'),
        saleDescription: s('saleDescription'),
        warehouseCode: item.warehouseCode ?? null,
        inventoryAccount: item.inventoryAccount ?? '',
        revenueAccount: item.revenueAccount ?? '',
        discountAccount: item.discountAccount ?? '',
        allowanceAccount: item.salesAllowanceAccount ?? '',
        returnAccount: item.salesReturnAccount ?? '',
        expenseAccount: item.expenseAccount ?? '',
        purchaseDiscountRate: item.purchaseDiscountRate ?? 0,
        purchasePrice: main('PURCHASE_FIXED'),
        otherPurchasePrices: own
          .filter((p) => p.priceKind === 'PURCHASE_FIXED' && !(!p.unit && p.currencyCode === 'VND'))
          .map((p) => ({ id: `${p.unit ?? ''}|${p.currencyCode}`, currencyCode: p.currencyCode, unit: p.unit ?? '', price: p.price })),
        salePrice1: main('SALE_1'),
        salePrice2: main('SALE_2'),
        salePrice3: main('SALE_3'),
        fixedSalePrice: main('SALE_FIXED'),
        priceIncludesTax: profile.priceIncludesTax === true,
        vatRate: item.vatRate,
        importTaxRate: item.importTaxRate ?? 0,
        exportTaxRate: item.exportTaxRate ?? 0,
        exciseGroup: s('exciseGroup'),
        hasDiscount: profile.hasDiscount === true,
        discountTiers: ((item.discountTiers as { fromQuantity: number | null; toQuantity: number | null; rate: number | null }[]) ?? []).map((t, i) => ({ id: `t${i + 1}`, ...t })),
        unitConversions: (conversionsOf.get(item.itemId) ?? []).map((c) => {
            const price = (kind: string) => own.find((p) => p.priceKind === kind && p.unit === c.unit && p.currencyCode === 'VND')?.price ?? 0;
            return { id: c.unit, unit: c.unit, rate: c.conversionRate, operator: c.operator, salePrice1: price('SALE_1'), salePrice2: price('SALE_2'), salePrice3: price('SALE_3'), fixedSalePrice: price('SALE_FIXED') };
          }),
        trackSpec: item.trackSpec,
        specCodes: (item.specCodes as unknown[]) ?? [],
        features: s('features'),
        hasImage: item.hasImage,
        isActive: item.isActive,
      };
    });
  }

  /** Danh sách: kèm tồn và giá trị tồn từ sổ kho, giá mua gần nhất (một đơn vị chính) từ chứng từ mua nhập kho. */
  async list() {
    const items = await this.load(this.db);
    const stock = await sql<{ id: string; quantity: string; value: string }>`
      SELECT item_id::text AS id, SUM(in_quantity - out_quantity)::text AS quantity, SUM(in_amount - out_amount)::text AS value FROM v_inventory_ledger GROUP BY item_id`.execute(this.db.withoutPlugins());
    const purchases = await sql<{ id: string; before_tax: string; tax: string; shipping: string }>`
      SELECT DISTINCT ON (l.item_id) l.item_id::text AS id,
             ROUND((l.amount - l.discount_amount) / r.main_quantity)::text AS before_tax, ROUND(l.vat_amount / r.main_quantity)::text AS tax,
             ROUND((l.shipping_amount + l.purchase_cost_amount) / r.main_quantity)::text AS shipping
      FROM purchase_voucher_line l JOIN purchase_voucher v ON v.purchase_voucher_id = l.purchase_voucher_id
      JOIN stock_receipt_line r ON r.purchase_voucher_line_id = l.line_id AND r.main_quantity > 0
      ORDER BY l.item_id, v.posting_date DESC, l.line_id DESC`.execute(this.db.withoutPlugins());
    const stockOf = new Map(stock.rows.map((r) => [r.id, r]));
    const purchaseOf = new Map(purchases.rows.map((r) => [r.id, r]));
    // Chưa có chứng từ mua nào thì lấy đơn giá mua gần nhất mang từ MISA (không có thuế, phí kèm theo).
    const carried = await this.db.selectFrom('itemPrice').select(['itemId', 'price']).where('priceKind', '=', 'PURCHASE_LAST').execute();
    const carriedOf = new Map(carried.map((r) => [r.itemId, r.price]));
    return items.map((item) => {
      const s = stockOf.get(item.id);
      const p = purchaseOf.get(item.id);
      const lastPurchase = p
        ? { costBeforeTax: Number(p.before_tax), costTax: Number(p.tax), costShipping: Number(p.shipping), cost: Number(p.before_tax) + Number(p.tax) + Number(p.shipping) }
        : carriedOf.has(item.id)
          ? { costBeforeTax: carriedOf.get(item.id)!, costTax: 0, costShipping: 0, cost: carriedOf.get(item.id)! }
          : null;
      return { ...item, stockQuantity: Number(s?.quantity ?? 0), stockValue: Number(s?.value ?? 0), lastPurchasePrice: lastPurchase?.costBeforeTax ?? 0, lastPurchase };
    });
  }

  async image(id: string) {
    const row = /^\d+$/.test(id) ? await this.db.selectFrom('item').select('imageData').where('itemId', '=', id).executeTakeFirst() : undefined;
    if (!row) throw notFound('Không tìm thấy vật tư hàng hóa.');
    return { image: row.imageData ?? '' };
  }

  async nextCode() {
    const rows = await this.db.selectFrom('item').select('itemCode').where('itemCode', '~', '^VT[0-9]+$').execute();
    const max = Math.max(0, ...rows.map((r) => Number(r.itemCode.slice(2))));
    return `VT${String(max + 1).padStart(5, '0')}`;
  }

  private async validate(trx: Trx, input: ItemInput, exceptId?: string) {
    let dup = trx.selectFrom('item').select('itemId').where(sql<boolean>`lower(item_code) = ${input.code.toLocaleLowerCase('vi')}`);
    if (exceptId) dup = dup.where('itemId', '<>', exceptId);
    if (await dup.executeTakeFirst()) throw conflict(`Mã "${input.code}" đã tồn tại.`);

    const units = input.unitConversions.map((c) => c.unit);
    if (new Set(units).size !== units.length) throw badRequest('Đơn vị chuyển đổi bị trùng.');
    if (units.includes(input.unit)) throw badRequest('Đơn vị chuyển đổi phải khác đơn vị tính chính.');
    if (input.unitConversions.some((c) => !c.rate || c.rate <= 0)) throw badRequest('Tỷ lệ chuyển đổi phải lớn hơn 0.');

    const missing = async (kind: string, codes: string[]) => {
      const unique = [...new Set(codes.filter(Boolean))];
      if (!unique.length) return [] as string[];
      const found = new Set((await trx.selectFrom('catalogEntry').select('code').where('kind', '=', kind).where('code', 'in', unique).execute()).map((r) => r.code));
      return unique.filter((c) => !found.has(c));
    };
    const badUnits = await missing('UNIT', [input.unit, ...units, ...input.otherPurchasePrices.map((p) => p.unit)]);
    if (badUnits.length) throw badRequest(`Đơn vị tính không còn tồn tại: ${badUnits.join(', ')}.`);
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if ((input.type === 'goods' || input.type === 'product') && !input.categoryCodes.some((c) => c.trim())) throw badRequest('Chọn nhóm vật tư hàng hóa.');
    const badGroups = await missing('ITEM_CATEGORY', input.categoryCodes);
    if (badGroups.length) throw badRequest(`Nhóm vật tư không còn tồn tại: ${badGroups.join(', ')}.`);

    const accounts = [input.inventoryAccount, input.revenueAccount, input.discountAccount, input.allowanceAccount, input.returnAccount, input.expenseAccount].filter(Boolean);
    if (accounts.length) {
      const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts).execute()).map((r) => r.accountNo));
      const bad = accounts.filter((a) => !found.has(a));
      if (bad.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${[...new Set(bad)].join(', ')}.`);
    }
  }

  private async warehouseId(trx: Trx, code: string | null) {
    if (!code) return null;
    const row = await trx.selectFrom('warehouse').select('warehouseId').where('warehouseCode', '=', code).executeTakeFirst();
    if (!row) throw badRequest('Kho ngầm định không còn tồn tại.');
    return row.warehouseId;
  }

  private async save(trx: Trx, input: ItemInput, id: string | null): Promise<string> {
    const profile: Record<string, unknown> = {};
    for (const key of PROFILE_KEYS) profile[key] = input[key];
    const values = {
      itemCode: input.code,
      itemName: input.name,
      itemType: TYPE_TO_NUM[input.type],
      mainUnit: input.unit,
      defaultWarehouseId: await this.warehouseId(trx, input.warehouseCode),
      categoryCodes: input.categoryCodes,
      vatRate: input.vatRate,
      importTaxRate: input.importTaxRate,
      exportTaxRate: input.exportTaxRate,
      purchaseDiscountRate: input.purchaseDiscountRate,
      inventoryAccount: input.inventoryAccount || null,
      revenueAccount: input.revenueAccount || null,
      discountAccount: input.discountAccount || null,
      salesAllowanceAccount: input.allowanceAccount || null,
      salesReturnAccount: input.returnAccount || null,
      expenseAccount: input.expenseAccount || null,
      trackSpec: input.trackSpec,
      minStockQuantity: input.minStock,
      discountTiers: JSON.stringify(input.discountTiers.map(({ fromQuantity, toQuantity, rate }) => ({ fromQuantity, toQuantity, rate }))),
      specCodes: JSON.stringify(input.specCodes),
      isActive: input.isActive,
      profile: JSON.stringify(profile),
      ...(input.image === undefined ? {} : { imageData: input.image || null }),
    };
    let itemId = id;
    if (id) {
      await trx.updateTable('item').set(values).where('itemId', '=', id).execute();
      await trx.deleteFrom('itemPrice').where('itemId', '=', id).where('priceKind', '<>', 'PURCHASE_LAST').execute();
      await trx.deleteFrom('itemUnitConversion').where('itemId', '=', id).execute();
    } else {
      itemId = (await trx.insertInto('item').values(values).returning('itemId').executeTakeFirstOrThrow()).itemId;
    }
    const prices: { itemId: string; priceKind: string; unit: string | null; currencyCode: string; price: number }[] = [];
    const add = (kind: string, price: number, unit: string | null = null, currency = 'VND') => {
      if (price > 0 || kind === 'PURCHASE_FIXED') prices.push({ itemId: itemId!, priceKind: kind, unit, currencyCode: currency, price });
    };
    add('SALE_1', input.salePrice1);
    add('SALE_2', input.salePrice2);
    add('SALE_3', input.salePrice3);
    add('SALE_FIXED', input.fixedSalePrice);
    if (input.purchasePrice > 0) add('PURCHASE_FIXED', input.purchasePrice);
    for (const p of input.otherPurchasePrices) add('PURCHASE_FIXED', p.price, p.unit || null, p.currencyCode);
    for (const c of input.unitConversions) {
      add('SALE_1', c.salePrice1, c.unit);
      add('SALE_2', c.salePrice2, c.unit);
      add('SALE_3', c.salePrice3, c.unit);
      add('SALE_FIXED', c.fixedSalePrice, c.unit);
    }
    // Hai dòng cùng (loại giá, đơn vị, loại tiền) thì lấy dòng sau.
    const unique = new Map(prices.map((p) => [`${p.priceKind}|${p.unit ?? ''}|${p.currencyCode}`, p]));
    if (unique.size) await trx.insertInto('itemPrice').values([...unique.values()]).execute();
    if (input.unitConversions.length) {
      await trx.insertInto('itemUnitConversion').values(input.unitConversions.map((c) => ({ itemId: itemId!, unit: c.unit, conversionRate: c.rate!, operator: c.operator }))).execute();
    }
    return itemId!;
  }

  /** Vật tư đang có theo mã (không phân biệt hoa thường), ở dạng gửi lên được cho `write`. */
  async findByCode(trx: Trx, code: string) {
    const row = await trx.selectFrom('item').select('itemId').where(sql<boolean>`lower(item_code) = ${code.toLocaleLowerCase('vi')}`).executeTakeFirst();
    return row ? (await this.load(trx, [row.itemId]))[0] : undefined;
  }

  /** Thêm (`id` null) hoặc sửa một vật tư trong giao dịch có sẵn (nhập từ Excel); không ghi nhật ký từng dòng. */
  async write(trx: Trx, input: ItemInput, id: string | null) {
    await this.validate(trx, input, id ?? undefined);
    await this.save(trx, input, id);
  }

  async create(input: ItemInput, actor: Actor) {
    this.can(actor);
    return this.db.transaction().execute(async (trx) => {
      await this.validate(trx, input);
      const id = await this.save(trx, input, null);
      await this.audit.record(auditActorOf(actor), { object: 'Vật tư hàng hóa', action: 'add', reference: `${input.code} - ${input.name}` }, trx);
      return (await this.load(trx, [id]))[0]!;
    });
  }

  async update(id: string, input: ItemInput, actor: Actor) {
    this.can(actor);
    return this.db.transaction().execute(async (trx) => {
      const before = (await this.load(trx, /^\d+$/.test(id) ? [id] : ['0']))[0];
      if (!before) throw notFound('Không tìm thấy vật tư hàng hóa.');
      await this.validate(trx, input, id);
      await this.save(trx, input, id);
      const after = (await this.load(trx, [id]))[0]!;
      const a = before as Record<string, unknown>;
      const b = after as Record<string, unknown>;
      const show = (v: unknown) => (Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? 'Có' : 'Không') : v);
      const lines = Object.keys(LABELS).filter((k) => String(show(a[k]) ?? '') !== String(show(b[k]) ?? '')).map((k) => `- ${changed(LABELS[k]!, show(a[k]), show(b[k]))}`);
      if (JSON.stringify([a.unitConversions, a.discountTiers, a.otherPurchasePrices]) !== JSON.stringify([b.unitConversions, b.discountTiers, b.otherPurchasePrices])) lines.push('- Đã sửa đơn vị chuyển đổi, chiết khấu hoặc giá mua khác.');
      await this.audit.record(auditActorOf(actor), { object: 'Vật tư hàng hóa', action: 'edit', reference: `${after.code} - ${after.name}`, detail: lines.join('\n') || undefined }, trx);
      return after;
    });
  }

  async remove(id: string, actor: Actor) {
    this.can(actor);
    await this.db.transaction().execute(async (trx) => {
      const row = /^\d+$/.test(id) ? await trx.selectFrom('item').select(['itemCode', 'itemName']).where('itemId', '=', id).executeTakeFirst() : undefined;
      if (!row) throw notFound('Không tìm thấy vật tư hàng hóa.');
      if (await isReferenced(trx, 'item', id, ['item_price', 'item_unit_conversion'])) throw conflict('Vật tư đã phát sinh chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
      await trx.deleteFrom('itemPrice').where('itemId', '=', id).execute();
      await trx.deleteFrom('itemUnitConversion').where('itemId', '=', id).execute();
      await trx.deleteFrom('item').where('itemId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Vật tư hàng hóa', action: 'delete', reference: `${row.itemCode} - ${row.itemName}` }, trx);
    });
  }
}
