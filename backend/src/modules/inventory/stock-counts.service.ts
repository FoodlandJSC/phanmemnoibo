import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { z } from 'zod';
import type { StockCount } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { groupBy } from '@/common/group';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const str = (max = 255) => z.string().trim().max(max).default('');
const qty = z.number().min(0).max(1e12).default(0);

export const stockCountSchema = z.object({
  countNo: z.string().trim().min(1, 'Nhập số biên bản.').max(50),
  countDate: isoDate,
  countTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).default('00:00:00'),
  toDate: isoDate,
  warehouseCode: str(50),
  purpose: str(500),
  conclusion: str(500),
  isProcessed: z.boolean().default(false),
  members: z.array(z.object({ id: z.string().default(''), name: str(), title: str(), represents: str() })).default([]),
  lines: z.array(z.object({
    id: z.string().default(''),
    itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
    itemName: str(500),
    warehouseCode: z.string().trim().min(1, 'Chọn kho cho từng dòng.'),
    unit: str(50),
    bookQuantity: z.number().max(1e12).default(0),
    countedQuantity: qty,
    goodQuantity: qty,
    poorQuantity: qty,
    lostQuantity: qty,
  })).default([]),
});
export type StockCountInput = z.infer<typeof stockCountSchema>;

/** Biên bản kiểm kê vật tư, hàng hóa (stocktake loại STOCK). */
@Injectable()
export class StockCountsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async load(db: Pick<Db, 'selectFrom'>, ids?: string[]): Promise<StockCount[]> {
    let q = db.selectFrom('stocktake as s').leftJoin('warehouse as w', 'w.warehouseId', 's.warehouseId').selectAll('s').select('w.warehouseCode').where('s.kind', '=', 'STOCK');
    if (ids) q = q.where('s.stocktakeId', 'in', ids);
    const rows = await q.orderBy('s.countDate', 'desc').orderBy('s.docNo', 'desc').execute();
    if (rows.length === 0) return [];
    const lines = await db.selectFrom('stocktakeLine as l').innerJoin('item as i', 'i.itemId', 'l.itemId').leftJoin('warehouse as w', 'w.warehouseId', 'l.warehouseId')
      .select(['l.lineId', 'l.stocktakeId', 'i.itemCode', 'i.itemName', 'w.warehouseCode', 'l.unit', 'l.bookQuantity', 'l.countedQuantity', 'l.goodQuantity', 'l.poorQuantity', 'l.lostQuantity', 'l.note'])
      .where('l.stocktakeId', 'in', rows.map((r) => r.stocktakeId)).orderBy('l.sortOrder').execute();
    const linesOf = groupBy(lines, (l) => l.stocktakeId);
    return rows.map((r) => ({
      id: r.stocktakeId, countNo: r.docNo, countDate: r.countDate, countTime: r.countTime ?? '00:00:00', toDate: r.countToDate, warehouseCode: r.warehouseCode ?? '', purpose: r.purpose ?? '', conclusion: r.conclusion ?? '',
      isProcessed: r.isResolved, members: (r.members ?? []) as unknown as StockCount['members'],
      lines: (linesOf.get(r.stocktakeId) ?? []).map((l) => ({ id: l.lineId, itemCode: l.itemCode, itemName: l.itemName, warehouseCode: l.warehouseCode ?? '', unit: l.unit, bookQuantity: l.bookQuantity, countedQuantity: l.countedQuantity, goodQuantity: l.goodQuantity, poorQuantity: l.poorQuantity, lostQuantity: l.lostQuantity })),
    }));
  }

  list() {
    return this.load(this.db);
  }

  nextNo() {
    return nextNumber(this.db, 'BBKK', 5, 0, [{ table: 'stocktake', column: 'doc_no' }]);
  }

  /** Số tồn theo sổ đến ngày (ĐVC), khóa là "mã hàng|mã kho". */
  async balances(toDate: string, warehouseCodes: string[]): Promise<Record<string, number>> {
    if (warehouseCodes.length === 0) return {};
    const rows = await sql<{ item_code: string; warehouse_code: string; qty: string }>`
      SELECT i.item_code, w.warehouse_code, SUM(l.in_quantity - l.out_quantity)::text AS qty
      FROM v_inventory_ledger l JOIN item i ON i.item_id = l.item_id JOIN warehouse w ON w.warehouse_id = l.warehouse_id
      WHERE l.posting_date <= ${toDate} AND w.warehouse_code = ANY(${warehouseCodes}::text[]) GROUP BY 1, 2`.execute(this.db.withoutPlugins());
    return Object.fromEntries(rows.rows.map((r) => [`${r.item_code}|${r.warehouse_code}`, Number(r.qty)]));
  }

  private async write(trx: any, input: StockCountInput, actor: Actor, id: string | null) {
    if (input.countDate < input.toDate) throw badRequest('Ngày lập không được trước ngày kiểm kê đến.');
    const dup = await trx.selectFrom('stocktake').select('stocktakeId').where('kind', '=', 'STOCK').where(sql<boolean>`lower(doc_no) = ${input.countNo.toLocaleLowerCase('vi')}`).$if(!!id, (q: any) => q.where('stocktakeId', '<>', id!)).executeTakeFirst();
    if (dup) throw conflict(`Số "${input.countNo}" đã tồn tại.`);
    const codes = [...new Set(input.lines.map((l) => l.itemCode))];
    const items = codes.length ? await trx.selectFrom('item').select(['itemId', 'itemCode']).where('itemCode', 'in', codes).execute() : [];
    const itemId = new Map<string, string>(items.map((i: any) => [i.itemCode, i.itemId]));
    const missing = codes.filter((c) => !itemId.has(c));
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);
    const whCodes = [...new Set([input.warehouseCode, ...input.lines.map((l) => l.warehouseCode)].filter(Boolean))];
    const wh = whCodes.length ? await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', whCodes).execute() : [];
    const warehouseId = new Map<string, string>(wh.map((w: any) => [w.warehouseCode, w.warehouseId]));
    const badWh = whCodes.filter((c) => !warehouseId.has(c));
    if (badWh.length) throw badRequest(`Kho không còn tồn tại: ${badWh.join(', ')}.`);
    const values = {
      docNo: input.countNo, countDate: input.countDate, countTime: input.countTime, countToDate: input.toDate, warehouseId: input.warehouseCode ? warehouseId.get(input.warehouseCode)! : null,
      purpose: input.purpose || null, conclusion: input.conclusion || null, isResolved: input.isProcessed, members: JSON.stringify(input.members),
    };
    if (id) {
      await trx.updateTable('stocktake').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('stocktakeId', '=', id).execute();
      await trx.deleteFrom('stocktakeLine').where('stocktakeId', '=', id).execute();
    } else {
      id = (await trx.insertInto('stocktake').values({ kind: 'STOCK', ...values, createdBy: actor.user.id }).returning('stocktakeId').executeTakeFirstOrThrow()).stocktakeId as string;
    }
    if (input.lines.length) {
      await trx.insertInto('stocktakeLine').values(input.lines.map((l, i) => ({
        stocktakeId: id!, sortOrder: i + 1, itemId: itemId.get(l.itemCode)!, warehouseId: warehouseId.get(l.warehouseCode)!, unit: l.unit || 'kg', bookQuantity: l.bookQuantity, countedQuantity: l.countedQuantity,
        goodQuantity: l.goodQuantity, poorQuantity: l.poorQuantity, lostQuantity: l.lostQuantity,
      }))).execute();
    }
    return id!;
  }

  async create(input: StockCountInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê vật tư, hàng hóa', action: 'add', reference: `Số: ${input.countNo}` }, trx);
      return (await this.load(trx, [id]))[0]!;
    });
  }

  async update(id: string, input: StockCountInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, [id]) : [];
      if (!before) throw notFound('Không tìm thấy bảng kiểm kê.');
      await this.write(trx, input, actor, id);
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê vật tư, hàng hóa', action: 'edit', reference: `Số: ${input.countNo}` }, trx);
      return (await this.load(trx, [id]))[0]!;
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, [id]) : [];
      if (!before) throw notFound('Không tìm thấy bảng kiểm kê.');
      await trx.deleteFrom('stocktake').where('stocktakeId', '=', id).where('kind', '=', 'STOCK').execute();
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê vật tư, hàng hóa', action: 'delete', reference: `Số: ${before.countNo}` }, trx);
    });
  }
}
