import { HttpException, Injectable, Logger } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { createEmptyItem, levelOf, openingVat, type FunctionKey, type ImportEntity, type ImportRequest, type ImportResult, type ImportRow } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, forbidden } from '@/common/errors';
import { isReferenced } from '@/common/references';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { toMain } from '../inventory/stock';
import { itemSchema, ItemsService, type ItemInput } from '../masterdata/items.service';
import { objectSchema, toObject, type ObjectInput } from '../objects/objects.mapper';
import { ObjectsService } from '../objects/objects.service';
import { OpeningService, type StockLineInput } from '../opening/opening.service';

type Trx = Transaction<DB>;
/** `[GIẢ ĐỊNH]` Đơn vị tính đặt cho dịch vụ, diễn giải khi file để trống. */
const SERVICE_UNIT = 'Lần';
type Values = ImportRow['values'];
type Outcome = 'created' | 'updated' | 'skipped';
type RefKind = 'UNIT' | 'ITEM_CATEGORY' | 'PARTNER_GROUP' | 'WAREHOUSE';

const FN: Record<ImportEntity, FunctionKey> = { customers: 'customers', vendors: 'vendors', items: 'items', 'opening-stock': 'openingBalances' };
const TITLE: Record<ImportEntity, string> = { customers: 'Khách hàng', vendors: 'Nhà cung cấp', items: 'Vật tư hàng hóa', 'opening-stock': 'Tồn kho đầu kỳ' };
const REF_LABEL: Record<RefKind, string> = { UNIT: 'Đơn vị tính', ITEM_CATEGORY: 'Nhóm vật tư, hàng hóa', PARTNER_GROUP: 'Nhóm khách hàng, nhà cung cấp', WAREHOUSE: 'Kho' };

const lower = (value: string) => value.trim().toLocaleLowerCase('vi');
const str = (values: Values, key: string) => String(values[key] ?? '').trim();

/** Số trong file: ô số của Excel, hoặc chữ kiểu "1.234.567,5", "1,234,567.5", "(3)". Ô trống trả undefined. */
export function numberOf(values: Values, key: string, label: string): number | undefined {
  const raw = values[key];
  if (typeof raw === 'number') return raw;
  let text = str(values, key).replace(/\s/g, '').replace(/%$/, '');
  if (!text) return undefined;
  const negative = /^\(.*\)$/.test(text);
  if (negative) text = text.slice(1, -1);
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) text = text.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, '');
  else text = text.replace(',', '.');
  const n = Number(text);
  if (!Number.isFinite(n)) throw badRequest(`${label} "${String(raw)}" không phải là số.`);
  return negative ? -n : n;
}

function boolOf(values: Values, key: string, label: string): boolean | undefined {
  const text = lower(str(values, key));
  if (!text) return undefined;
  if (['1', 'true', 'có', 'x', 'yes'].includes(text)) return true;
  if (['0', 'false', 'không', 'no'].includes(text)) return false;
  throw badRequest(`${label} "${str(values, key)}" không đọc được (dùng Có/Không).`);
}

function dateOf(values: Values, key: string, label: string): string | undefined {
  const text = str(values, key);
  if (!text) return undefined;
  const vn = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const iso = vn ? `${vn[3]}-${vn[2]!.padStart(2, '0')}-${vn[1]!.padStart(2, '0')}` : text.slice(0, 10);
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) {
    throw badRequest(`${label} "${text}" không phải là ngày (dùng dd/mm/yyyy).`);
  }
  return iso;
}

/** Thuế suất ghi trong file tồn đầu kỳ; ô trống trả undefined. Ô định dạng phần trăm của Excel là 0,08. */
function rateOf(values: Values) {
  if (/^(kct|kkknt|không)/i.test(str(values, 'vatRate'))) return 0;
  const rate = numberOf(values, 'vatRate', 'Thuế suất GTGT');
  if (rate === undefined) return undefined;
  if (rate < 0 || rate > 100) throw badRequest('Thuế suất GTGT phải từ 0 đến 100%.');
  return rate > 0 && rate < 1 ? Math.round(rate * 1000) / 10 : rate;
}

const messageOf = (error: unknown) => {
  if (error instanceof HttpException) {
    const body = error.getResponse() as string | { message?: string };
    return typeof body === 'string' ? body : (body.message ?? error.message);
  }
  new Logger('Import').error(error);
  return 'Không ghi được dòng này.';
};

/** Danh mục phụ (đơn vị, nhóm, kho) theo mã hoặc tên; chưa có thì tạo. Dòng lỗi thì bỏ luôn phần đã tạo cho dòng đó. */
class Refs {
  private maps = new Map<RefKind, Map<string, string>>();
  private pending: { kind: RefKind; keys: string[]; name: string }[] = [];
  private created = new Map<RefKind, string[]>();

  constructor(
    private readonly trx: Trx,
    private readonly actor: Actor,
  ) {}

  private async map(kind: RefKind) {
    let map = this.maps.get(kind);
    if (map) return map;
    map = new Map();
    const rows =
      kind === 'WAREHOUSE'
        ? await this.trx.selectFrom('warehouse').select(['warehouseCode as code', 'warehouseName as name']).execute()
        : await this.trx.selectFrom('catalogEntry').select(['code', 'name']).where('kind', '=', kind).execute();
    // Mã được ưu tiên hơn tên.
    for (const r of rows) map.set(lower(r.name), r.code);
    for (const r of rows) map.set(lower(r.code), r.code);
    this.maps.set(kind, map);
    return map;
  }

  async resolve(kind: RefKind, value: string): Promise<string> {
    const map = await this.map(kind);
    const found = map.get(lower(value));
    if (found) return found;
    if (value.length > (kind === 'UNIT' ? 50 : 255)) throw badRequest(`${REF_LABEL[kind]} "${value.slice(0, 40)}..." quá dài.`);
    let code = value.slice(0, 50).trim();
    for (let n = 2; map.has(lower(code)); n++) code = `${value.slice(0, 46).trim()}-${n}`;
    if (kind === 'WAREHOUSE') {
      if (levelOf(this.actor.role, 'warehouses') !== 'full') throw badRequest(`Chưa có kho "${value}" và bạn không có quyền thêm kho.`);
      await this.trx.insertInto('warehouse').values({ warehouseCode: code, warehouseName: value, isActive: true }).execute();
    } else {
      await this.trx.insertInto('catalogEntry').values({ kind, code, name: value, isActive: true, attrs: '{}' }).execute();
    }
    const keys = [lower(value), lower(code)];
    for (const key of keys) map.set(key, code);
    this.pending.push({ kind, keys, name: value });
    return code;
  }

  async resolveList(kind: RefKind, value: string) {
    const out: string[] = [];
    for (const part of value.split(';').map((p) => p.trim()).filter(Boolean)) out.push(await this.resolve(kind, part));
    return [...new Set(out)];
  }

  commit() {
    for (const p of this.pending) this.created.set(p.kind, [...(this.created.get(p.kind) ?? []), p.name]);
    this.pending = [];
  }

  discard() {
    for (const p of this.pending) for (const key of p.keys) this.maps.get(p.kind)!.delete(key);
    this.pending = [];
  }

  summary() {
    return [...this.created].map(([kind, names]) => ({ label: REF_LABEL[kind], names }));
  }
}

/**
 * Nhập danh mục và tồn đầu kỳ từ Excel. Cả file chạy trong một giao dịch, mỗi dòng một savepoint: dòng lỗi bị bỏ và
 * báo lại, các dòng còn lại vẫn ghi. `dryRun` chạy y hệt rồi hủy giao dịch, nên bản xem trước đúng với lúc ghi thật.
 */
@Injectable()
export class ImportService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly objects: ObjectsService,
    private readonly items: ItemsService,
    private readonly opening: OpeningService,
  ) {}

  async run(entity: ImportEntity, req: ImportRequest, actor: Actor): Promise<ImportResult> {
    if (levelOf(actor.role, FN[entity]) !== 'full') throw forbidden();
    const result: ImportResult = { created: 0, updated: 0, skipped: 0, errors: [], warnings: [], newRefs: [] };
    const rollback = new Error('rollback');
    try {
      await this.db.transaction().execute(async (trx) => {
        const refs = new Refs(trx, actor);
        if (entity === 'items') await this.importItems(trx, refs, req, result);
        else if (entity === 'opening-stock') await this.importStock(trx, req, actor, result);
        else await this.importPartners(trx, refs, entity === 'customers' ? 'customer' : 'vendor', req, actor, result);
        result.newRefs = refs.summary();
        if (req.dryRun) throw rollback;
        // Tồn đầu kỳ đã ghi nhật ký trong phần lưu.
        if (entity !== 'opening-stock' && result.created + result.updated > 0) {
          await this.audit.record(
            auditActorOf(actor),
            { object: TITLE[entity], action: 'add', reference: 'Nhập từ Excel', detail: `- Thêm ${result.created}, cập nhật ${result.updated}, bỏ qua ${result.skipped}, lỗi ${result.errors.length} dòng.` },
            trx,
          );
        }
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    return result;
  }

  private async row(trx: Trx, refs: Refs | null, result: ImportResult, row: number, code: string, write: () => Promise<Outcome>) {
    await sql`SAVEPOINT import_row`.execute(trx);
    try {
      const outcome = await write();
      await sql`RELEASE SAVEPOINT import_row`.execute(trx);
      refs?.commit();
      result[outcome] += 1;
    } catch (error) {
      await sql`ROLLBACK TO SAVEPOINT import_row`.execute(trx);
      refs?.discard();
      result.errors.push({ row, code, message: messageOf(error) });
    }
  }

  private async importPartners(trx: Trx, refs: Refs, role: 'customer' | 'vendor', req: ImportRequest, actor: Actor, result: ImportResult) {
    const flag = role === 'customer' ? 'isCustomer' : 'isVendor';
    const seen = new Set<string>();
    for (const { row, values } of req.rows) {
      const code = str(values, 'code');
      const name = str(values, 'name');
      // Dòng trống hoặc dòng cộng cuối bảng.
      if (!code && !name) continue;
      if (/^số dòng\s*=/i.test(code)) continue;
      if (code && seen.has(lower(code))) result.warnings.push({ row, code, message: 'Mã lặp lại trong file.' });
      seen.add(lower(code));
      await this.row(trx, refs, result, row, code, async () => {
        if (!code) throw badRequest('Chưa có mã.');
        const current = await trx.selectFrom('accountObject').selectAll().where(sql<boolean>`lower(object_code) = ${lower(code)}`).executeTakeFirst();
        const hasRole = !!current?.[flag];
        if (hasRole && !req.updateExisting) return 'skipped';

        const patch: Record<string, unknown> = {};
        if (!current || req.updateExisting) {
          for (const key of ['name', 'address', 'taxCode', 'phone', 'email', 'website', 'fax', 'region', 'province', 'contactName', 'contactTitle', 'contactMobile', 'contactEmail', 'description']) {
            if (str(values, key)) patch[key] = str(values, key);
          }
          if (str(values, 'groups')) patch.groupCodes = await refs.resolveList('PARTNER_GROUP', str(values, 'groups'));
          const individual = boolOf(values, 'individual', 'Là tổ chức/cá nhân');
          if (individual !== undefined) patch.isOrganization = !individual;
          const other = role === 'customer' ? 'isVendor' : 'isCustomer';
          if (boolOf(values, other, role === 'customer' ? 'Là nhà cung cấp' : 'Là khách hàng')) patch[other] = true;
          const inactive = boolOf(values, 'inactive', 'Ngừng theo dõi');
          if (inactive !== undefined) patch.isActive = !inactive;
          const days = numberOf(values, 'creditDays', 'Số ngày được nợ');
          if (days !== undefined) patch.creditDays = days;
          const max = numberOf(values, 'maxDebtAmount', 'Số nợ tối đa');
          if (max !== undefined) patch.maxDebtAmount = max;
          if (str(values, 'bankAccountNumber') || str(values, 'bankName')) {
            patch.bankAccounts = [{ accountNumber: str(values, 'bankAccountNumber'), bankName: str(values, 'bankName'), branch: str(values, 'bankBranch'), province: '' }];
          }
        }

        const base = current ? toObject(current, true) : { code, name };
        const input: Record<string, unknown> = { ...base, ...patch, [flag]: true };
        input.code = current?.objectCode ?? code;
        // Ô điện thoại của MISA hay chứa nhiều số kèm tên: giữ đủ ở diễn giải.
        const phone = String(input.phone ?? '');
        if (phone.length > 50) {
          input.phone = phone.slice(0, 50);
          input.description = [input.description, `Điện thoại: ${phone}`].filter(Boolean).join(' | ').slice(0, 1000);
          result.warnings.push({ row, code, message: 'Điện thoại dài hơn 50 ký tự: đã cắt bớt, ghi đủ vào Diễn giải.' });
        }
        const parsed = objectSchema.safeParse(input);
        if (!parsed.success) throw badRequest(parsed.error.issues.map((i) => (/[À-ỹ]/.test(i.message) ? i.message : `${i.path.join('.')}: ${i.message}`)).join(' '));
        await this.objects.write(trx, parsed.data as ObjectInput, actor, current);
        if (current && !hasRole) result.warnings.push({ row, code, message: `Mã đã có trong danh mục, thêm vai trò ${role === 'customer' ? 'khách hàng' : 'nhà cung cấp'}.` });
        return current ? 'updated' : 'created';
      });
    }
  }

  private async importItems(trx: Trx, refs: Refs, req: ImportRequest, result: ImportResult) {
    // Một mã có thể có nhiều dòng đơn vị chuyển đổi: dòng sau để trống mã hoặc lặp lại mã.
    const groups: { row: number; code: string; values: Values; conversions: Values[] }[] = [];
    const byCode = new Map<string, (typeof groups)[number]>();
    for (const { row, values } of req.rows) {
      const code = str(values, 'code');
      const hasUnit = !!str(values, 'convUnit');
      if (!code) {
        const last = groups[groups.length - 1];
        if (hasUnit && last) last.conversions.push(values);
        else if (str(values, 'name')) result.errors.push({ row, code, message: 'Chưa có mã vật tư.' });
        continue;
      }
      if (/^số dòng\s*=/i.test(code)) continue;
      const same = byCode.get(lower(code));
      if (same) {
        if (hasUnit) same.conversions.push(values);
        else result.warnings.push({ row, code, message: 'Mã lặp lại trong file, lấy dòng đầu.' });
        continue;
      }
      const group = { row, code, values, conversions: hasUnit ? [values] : [] };
      groups.push(group);
      byCode.set(lower(code), group);
    }

    const TYPES: Record<string, ItemInput['type']> = { 'vật tư hàng hóa': 'goods', 'vật tư, hàng hóa': 'goods', 'hàng hóa': 'goods', 'thành phẩm': 'product', 'dịch vụ': 'service', 'chỉ là diễn giải': 'description', 'diễn giải': 'description' };
    const texts = ['name', 'description', 'purchaseDescription', 'saleDescription', 'warrantyPeriod', 'origin', 'inventoryAccount', 'revenueAccount', 'discountAccount', 'allowanceAccount', 'returnAccount', 'expenseAccount', 'exciseGroup', 'features'];
    const numbers: [string, string][] = [
      ['minStock', 'Số lượng tồn tối thiểu'], ['purchaseDiscountRate', 'Tỷ lệ chiết khấu mua hàng'], ['purchasePrice', 'Đơn giá mua cố định'],
      ['salePrice1', 'Đơn giá bán 1'], ['salePrice2', 'Đơn giá bán 2'], ['salePrice3', 'Đơn giá bán 3'], ['fixedSalePrice', 'Đơn giá cố định'],
      ['importTaxRate', 'Thuế suất thuế NK'], ['exportTaxRate', 'Thuế suất thuế XK'],
    ];

    for (const { row, code, values, conversions } of groups) {
      await this.row(trx, refs, result, row, code, async () => {
        const current = await this.items.findByCode(trx, code);
        if (current && !req.updateExisting) return 'skipped';

        const patch: Record<string, unknown> = {};
        for (const key of texts) if (str(values, key)) patch[key] = str(values, key);
        for (const [key, label] of numbers) {
          const n = numberOf(values, key, label);
          if (n !== undefined) patch[key] = n;
        }
        const type = lower(str(values, 'type'));
        if (type) {
          if (!TYPES[type]) throw badRequest(`Tính chất "${str(values, 'type')}" không có (Vật tư hàng hóa, Thành phẩm, Dịch vụ, Chỉ là diễn giải).`);
          patch.type = TYPES[type];
        }
        if (str(values, 'groups')) patch.categoryCodes = await refs.resolveList('ITEM_CATEGORY', str(values, 'groups'));
        if (str(values, 'unit')) patch.unit = await refs.resolve('UNIT', str(values, 'unit'));
        if (str(values, 'warehouse')) patch.warehouseCode = await refs.resolve('WAREHOUSE', str(values, 'warehouse'));
        const inactive = boolOf(values, 'inactive', 'Ngừng theo dõi');
        if (inactive !== undefined) patch.isActive = !inactive;
        const withTax = boolOf(values, 'priceIncludesTax', 'Là đơn giá sau thuế');
        if (withTax !== undefined) patch.priceIncludesTax = withTax;
        const vat = str(values, 'vatRate');
        if (vat) patch.vatRate = /^(kct|kkknt|không)/i.test(vat) ? null : numberOf(values, 'vatRate', 'Thuế suất GTGT');

        const base = current ?? { ...createEmptyItem(), code };
        const input: Record<string, unknown> = { ...base, ...patch, code: current?.code ?? code };
        if (!input.unit && (input.type === 'service' || input.type === 'description')) {
          input.unit = await refs.resolve('UNIT', SERVICE_UNIT);
          result.warnings.push({ row, code, message: `Dịch vụ chưa có đơn vị tính: đặt là "${SERVICE_UNIT}".` });
        }

        if (conversions.length) {
          const units = new Map((base.unitConversions ?? []).map((u) => [lower(u.unit), { ...u }]));
          for (const conv of conversions) {
            const unit = await refs.resolve('UNIT', str(conv, 'convUnit'));
            const operator = lower(str(conv, 'convOperator'));
            const next: Record<string, unknown> = { ...units.get(lower(unit)), unit };
            const rate = numberOf(conv, 'convRate', 'Tỷ lệ chuyển đổi');
            if (rate !== undefined) next.rate = rate;
            if (operator) next.operator = operator === '/' || operator.includes('chia') ? '/' : '*';
            for (const [from, to, label] of [['convSalePrice1', 'salePrice1', 'Đơn giá bán 1'], ['convSalePrice2', 'salePrice2', 'Đơn giá bán 2'], ['convSalePrice3', 'salePrice3', 'Đơn giá bán 3'], ['convFixedSalePrice', 'fixedSalePrice', 'Đơn giá cố định']] as const) {
              const n = numberOf(conv, from, label);
              if (n !== undefined) next[to] = n;
            }
            units.set(lower(unit), next as never);
          }
          input.unitConversions = [...units.values()].map((u) => ({ ...u, rate: u.rate ?? null }));
        }

        if (current && lower(String(input.unit)) !== lower(current.unit) && (await isReferenced(trx, 'item', current.id, ['item_price', 'item_unit_conversion']))) {
          throw badRequest(`Vật tư đã phát sinh chứng từ, không đổi được ĐVT chính từ "${current.unit}".`);
        }
        const parsed = itemSchema.safeParse(input);
        if (!parsed.success) throw badRequest(parsed.error.issues.map((i) => (/[À-ỹ]/.test(i.message) ? i.message : `${i.path.join('.')}: ${i.message}`)).join(' '));
        await this.items.write(trx, parsed.data, current?.id ?? null);
        return current ? 'updated' : 'created';
      });
    }
  }

  /** Thêm dòng vào tồn đầu kỳ. Trùng kho, mã hàng, số lô, hạn dùng với dòng đang có thì cập nhật hoặc bỏ qua. */
  private async importStock(trx: Trx, req: ImportRequest, actor: Actor, result: ImportResult) {
    if (!req.performerId) throw badRequest('Chọn người thực hiện.');
    if (!req.receiptDate) throw badRequest('Chọn ngày nhập kho.');

    const items = await trx.selectFrom('item').select(['itemId', 'itemCode', 'itemType', 'mainUnit', 'defaultWarehouseId', 'vatRate']).execute();
    const conversions = await trx.selectFrom('itemUnitConversion').select(['itemId', 'unit', 'conversionRate', 'operator']).execute();
    const warehouses = await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode', 'warehouseName']).execute();
    const itemBy = new Map(items.map((i) => [lower(i.itemCode), i]));
    const warehouseBy = new Map([...warehouses.map((w) => [lower(w.warehouseName), w] as const), ...warehouses.map((w) => [lower(w.warehouseCode), w] as const)]);
    const issuedRows = await sql<{ id: string; n: string }>`SELECT stock_receipt_line_id::text AS id, SUM(quantity)::text AS n FROM stock_issue_allocation GROUP BY 1`.execute(trx.withoutPlugins());
    const issued = new Map(issuedRows.rows.map((r) => [r.id, Number(r.n)]));

    const existing = await this.opening.stockLines(trx);
    const lines: StockLineInput[] = existing.map((l) => ({ id: l.id, receiptDate: l.receiptDate, receiptNo: l.receiptNo, itemId: l.itemId!, warehouseCode: l.warehouseCode, unit: l.unit, quantity: l.quantity, value: l.value, vatAmount: l.vatAmount, lotNo: l.lotNo, expiryDate: l.expiryDate }));
    const keyOf = (l: Pick<StockLineInput, 'warehouseCode' | 'itemId' | 'lotNo' | 'expiryDate'>) => `${l.warehouseCode}|${l.itemId}|${lower(l.lotNo)}|${l.expiryDate ?? ''}`;
    const open = new Map<string, number[]>();
    lines.forEach((l, i) => open.set(keyOf(l), [...(open.get(keyOf(l)) ?? []), i]));
    let changed = 0;

    for (const { row, values } of req.rows) {
      const code = str(values, 'code');
      // Dòng tên kho, dòng cộng của báo cáo tồn kho không có mã hàng.
      if (!code || /^số dòng\s*=/i.test(code)) continue;
      await this.row(trx, null, result, row, code, async () => {
        const quantity = numberOf(values, 'quantity', 'Số lượng') ?? 0;
        const price = numberOf(values, 'unitPrice', 'Đơn giá');
        const value = numberOf(values, 'value', 'Giá trị tồn') ?? (price === undefined ? undefined : Math.round(quantity * price));
        if (quantity === 0) {
          if (value) result.warnings.push({ row, code, message: `Số lượng 0 nhưng giá trị ${value.toLocaleString('vi-VN')}: bỏ qua.` });
          return 'skipped';
        }
        const item = itemBy.get(lower(code));
        if (!item) throw badRequest('Không có mã hàng này trong danh mục vật tư.');
        if (item.itemType === 4 || item.itemType === 5) throw badRequest('Dịch vụ, diễn giải không có tồn kho.');
        const named = str(values, 'warehouse');
        const warehouse = named ? warehouseBy.get(lower(named)) : warehouses.find((w) => w.warehouseId === item.defaultWarehouseId);
        if (!warehouse) throw badRequest(named ? `Không có kho "${named}" (so theo mã hoặc tên kho).` : 'Chưa có mã kho và vật tư không có kho ngầm định.');
        const unitText = str(values, 'unit') || item.mainUnit;
        const conversion = lower(unitText) === lower(item.mainUnit) ? undefined : conversions.find((c) => c.itemId === item.itemId && lower(c.unit) === lower(unitText));
        if (!conversion && lower(unitText) !== lower(item.mainUnit)) throw badRequest(`Đơn vị "${unitText}" không phải đơn vị chính hay đơn vị chuyển đổi của vật tư.`);
        if (value === undefined) result.warnings.push({ row, code, message: 'Chưa có giá trị tồn hoặc đơn giá, ghi 0.' });
        if (quantity < 0) result.warnings.push({ row, code, message: 'Số lượng âm.' });
        // Giá vốn của lô phải gồm thuế: lấy thuế suất ghi trong file, không có thì của mặt hàng.
        const rate = rateOf(values) ?? item.vatRate;
        if (rate === null) result.warnings.push({ row, code, message: 'Vật tư chưa có thuế suất GTGT: giá vốn lô này chưa có thuế.' });
        const given = value ?? 0;
        const vatAmount = req.valuesIncludeVat ? Math.round((given * (rate ?? 0)) / (100 + (rate ?? 0))) : openingVat(given, rate ?? 0);

        const lotNo = str(values, 'lotNo');
        const expiryDate = dateOf(values, 'expiryDate', 'Hạn sử dụng') ?? null;
        const line: StockLineInput = {
          id: '', receiptDate: dateOf(values, 'receiptDate', 'Ngày nhập kho') ?? req.receiptDate!, receiptNo: str(values, 'receiptNo') || 'OPN', itemId: item.itemId,
          warehouseCode: warehouse.warehouseCode, unit: conversion?.unit ?? item.mainUnit, quantity, value: req.valuesIncludeVat ? given - vatAmount : given, vatAmount, lotNo, expiryDate,
        };
        const at = open.get(keyOf(line))?.[0];
        if (at === undefined) {
          lines.push(line);
          changed += 1;
          return 'created';
        }
        open.get(keyOf(line))!.shift();
        if (!req.updateExisting) return 'skipped';
        const old = lines[at]!;
        const used = issued.get(old.id) ?? 0;
        const main = toMain(quantity, { mainUnit: item.mainUnit, rate: conversion?.conversionRate ?? 1, operator: (conversion?.operator as '*' | '/') ?? '*' });
        if (used > 0 && main < used) throw badRequest(`Lô này đã xuất ${used}, không được giảm dưới số đã xuất.`);
        lines[at] = { ...line, id: old.id, receiptNo: old.receiptNo, receiptDate: str(values, 'receiptDate') ? line.receiptDate : old.receiptDate };
        changed += 1;
        return 'updated';
      });
    }
    if (changed) await this.opening.saveStockIn(trx, lines, req.performerId, actor);
  }
}
