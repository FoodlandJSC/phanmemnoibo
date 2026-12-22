import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import type { StockTransferLine, StockTransferRow } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { allocateFifo, assertReceiptNotUsed, insertReceipt, issueVat, toMain, totalVat, unitInfo } from './stock';
import { firstBy, groupBy } from '@/common/group';

type Trx = Transaction<DB>;
type Conn = Db | Trx;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const str = (max = 255) => z.string().trim().max(max).default('');
const money = z.number().min(0).max(1e15).default(0);

const line = z.object({
  id: z.string().default(''),
  itemId: z.string().default(''),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: str(500),
  fromWarehouse: z.string().trim().min(1, 'Chọn kho xuất.'),
  toWarehouse: z.string().trim().min(1, 'Chọn kho nhập.'),
  debitAccount: str(20),
  creditAccount: str(20),
  specCode: str(100),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.'),
  quantity: z.number().gt(0, 'Số lượng phải lớn hơn 0.'),
  unitPrice: money,
  amount: money,
  lotId: z.string().regex(/^\d+$/).nullable().default(null),
  receiptNo: str(50),
  lotNo: str(100),
  expiryDate: isoDate.nullable().default(null),
  statCode: str(50),
  offsetNo: str(50),
});

export const stockTransferSchema = z.object({
  transferNo: z.string().trim().min(1, 'Nhập số chứng từ.').max(50),
  postingDate: isoDate,
  voucherDate: isoDate,
  transporterId: z.string().regex(/^\d+$/).nullable().default(null),
  transporterName: str(),
  description: str(500),
  referenceNote: str(500),
  lines: z.array(line).min(1, 'Phiếu cần có ít nhất một dòng hàng.'),
});
export type StockTransferInput = z.infer<typeof stockTransferSchema>;

@Injectable()
export class StockTransfersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async load(db: Conn, where: { ids?: string[]; from?: string; to?: string }) {
    let q = db.selectFrom('stockIssue as s').selectAll('s').where('s.issueType', '=', 3);
    if (where.ids) q = q.where('s.stockIssueId', 'in', where.ids);
    if (where.from) q = q.where('s.postingDate', '>=', where.from);
    if (where.to) q = q.where('s.postingDate', '<=', where.to);
    const heads = await q.orderBy('s.postingDate', 'desc').orderBy('s.docNo', 'desc').execute();
    if (heads.length === 0) return [];
    const ids = heads.map((h) => h.stockIssueId);
    const lines = await db
      .selectFrom('stockIssueLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .innerJoin('warehouse as w', 'w.warehouseId', 'l.warehouseId')
      .selectAll('l')
      .select(['i.itemCode', 'w.warehouseCode as fromWarehouse'])
      .where('l.stockIssueId', 'in', ids)
      .orderBy('l.sortOrder')
      .execute();
    const toLines = lines.length
      ? await db.selectFrom('stockReceiptLine as r').innerJoin('warehouse as w', 'w.warehouseId', 'r.warehouseId').select(['r.transferIssueLineId', 'w.warehouseCode as toWarehouse']).where('r.transferIssueLineId', 'in', lines.map((l) => l.lineId)).execute()
      : [];
    const allocs = lines.length
      ? await db.selectFrom('stockIssueAllocation as a').innerJoin('stockReceiptLine as r', 'r.lineId', 'a.stockReceiptLineId').innerJoin('stockReceipt as sr', 'sr.stockReceiptId', 'r.stockReceiptId').select(['a.stockIssueLineId', 'a.stockReceiptLineId', 'r.lotNo', 'r.expiryDate', 'sr.docNo as receiptNo']).where('a.stockIssueLineId', 'in', lines.map((l) => l.lineId)).execute()
      : [];
    const linesOf = groupBy(lines, (l) => l.stockIssueId);
    const allocationOf = firstBy(allocs, (x) => x.stockIssueLineId);
    const toOf = firstBy(toLines, (t) => t.transferIssueLineId);
    return heads.map((h) => ({
      id: h.stockIssueId,
      transferNo: h.docNo,
      postingDate: h.postingDate,
      voucherDate: h.docDate,
      transporterId: h.transporterId,
      transporterName: h.transporterName ?? '',
      description: h.description ?? '',
      referenceNote: h.referenceNote ?? '',
      lines: (linesOf.get(h.stockIssueId) ?? [])
        .map((l): StockTransferLine => {
          const a = allocationOf.get(l.lineId);
          const x = (l.extra ?? {}) as Record<string, string>;
          return {
            id: l.lineId, itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, fromWarehouse: l.fromWarehouse, toWarehouse: toOf.get(l.lineId)?.toWarehouse ?? '',
            debitAccount: l.debitAccount, creditAccount: l.creditAccount, specCode: l.specCode ?? '', unit: l.unit, quantity: l.quantity, unitPrice: l.unitCost, amount: l.costAmount,
            lotId: a?.stockReceiptLineId ?? null, receiptNo: a?.receiptNo ?? '', lotNo: a?.lotNo ?? '', expiryDate: a?.expiryDate ?? null, statCode: l.statCode ?? '', offsetNo: x.offsetNo ?? '',
          };
        }),
    }));
  }

  async list(params: { from: string; to: string }): Promise<StockTransferRow[]> {
    const transfers = await this.load(this.db, params);
    return transfers.map((t) => ({
      id: t.id,
      postingDate: t.postingDate,
      voucherDate: t.voucherDate,
      transferNo: t.transferNo,
      description: t.description,
      totalAmount: t.lines.reduce((s, l) => s + l.amount, 0),
      transporterName: t.transporterName,
      fromWarehouses: [...new Set(t.lines.map((l) => l.fromWarehouse))].join(', '),
      toWarehouses: [...new Set(t.lines.map((l) => l.toWarehouse))].join(', '),
      lines: t.lines,
    }));
  }

  async get(idValue: string) {
    const [t] = /^\d+$/.test(idValue) ? await this.load(this.db, { ids: [idValue] }) : [];
    if (!t) throw notFound('Không tìm thấy phiếu chuyển kho.');
    return t;
  }

  async nextNo() {
    return nextNumber(this.db, 'CK', 6, 0, [{ table: 'stock_issue', column: 'doc_no' }]);
  }

  /** Hàng chuyển đi bớt ở lô nguồn, thành phiếu nhập loại 4 ở kho nhận, giữ số lô, hạn dùng, giá vốn. */
  private async write(trx: Trx, input: StockTransferInput, actor: Actor, transferId: string | null) {
    if (input.postingDate < input.voucherDate) throw badRequest('Ngày hạch toán không được trước ngày chứng từ.');
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.description.trim()) throw badRequest('Nhập diễn giải.');
    const dup =
      (await trx.selectFrom('stockIssue').select('stockIssueId').where(sql<boolean>`lower(doc_no) = ${input.transferNo.toLocaleLowerCase('vi')}`).$if(!!transferId, (q) => q.where('stockIssueId', '<>', transferId!)).executeTakeFirst()) ??
      (await trx.selectFrom('stockReceipt').select('stockReceiptId').where(sql<boolean>`lower(doc_no) = ${input.transferNo.toLocaleLowerCase('vi')}`).$if(!!transferId, (q) => q.where(sql<boolean>`transfer_issue_id is distinct from ${transferId}`)).executeTakeFirst());
    if (dup) throw conflict(`Số chứng từ "${input.transferNo}" đã tồn tại.`);
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode']).where('itemCode', 'in', [...new Set(input.lines.map((l) => l.itemCode))]).execute();
    const itemId = new Map(items.map((i) => [i.itemCode, i.itemId]));
    const codes = [...new Set(input.lines.flatMap((l) => [l.fromWarehouse, l.toWarehouse]))];
    const wh = await trx.selectFrom('warehouse').select(['warehouseId', 'warehouseCode']).where('warehouseCode', 'in', codes).execute();
    const warehouseId = new Map(wh.map((w) => [w.warehouseCode, w.warehouseId]));
    for (const l of input.lines) {
      if (!itemId.has(l.itemCode)) throw badRequest(`Mã hàng không còn tồn tại: ${l.itemCode}.`);
      if (!warehouseId.has(l.fromWarehouse) || !warehouseId.has(l.toWarehouse)) throw badRequest(`${l.itemCode}: kho không còn tồn tại.`);
      if (l.toWarehouse === l.fromWarehouse) throw badRequest(`${l.itemCode}: kho nhập phải khác kho xuất.`);
      if (!l.lotId) throw badRequest(`${l.itemCode}: chọn phiếu nhập để chuyển.`);
    }
    const accounts = [...new Set(input.lines.flatMap((l) => [l.debitAccount, l.creditAccount]).filter(Boolean))];
    if (accounts.length) {
      const found = new Set((await trx.selectFrom('account').select('accountNo').where('accountNo', 'in', accounts).execute()).map((a) => a.accountNo));
      const unknown = accounts.filter((a) => !found.has(a));
      if (unknown.length) throw badRequest(`Tài khoản không có trong hệ thống tài khoản: ${unknown.join(', ')}.`);
    }
    if (transferId) {
      const receipt = await trx.selectFrom('stockReceipt').select('stockReceiptId').where('transferIssueId', '=', transferId).executeTakeFirst();
      if (receipt) {
        await assertReceiptNotUsed(trx, { stockReceiptId: receipt.stockReceiptId }, 'Hàng chuyển đến theo phiếu này đã được xuất, không sửa hoặc xóa được.');
        await trx.deleteFrom('stockReceipt').where('stockReceiptId', '=', receipt.stockReceiptId).execute();
      }
      await trx.deleteFrom('stockIssue').where('stockIssueId', '=', transferId).execute();
    }
    const info = await unitInfo(trx, [...itemId.values()]);
    const issue = await trx
      .insertInto('stockIssue')
      .values({ ...(transferId ? { stockIssueId: transferId } : {}), issueType: 3, docNo: input.transferNo, postingDate: input.postingDate, docDate: input.voucherDate, description: input.description || null, referenceNote: input.referenceNote || null, transporterId: input.transporterId, transporterName: input.transporterName || null, isPosted: true, postedAt: new Date(), createdBy: actor.user.id })
      .returning('stockIssueId')
      .executeTakeFirstOrThrow();
    const received: Parameters<typeof insertReceipt>[2] = [];
    let n = 0;
    let total = 0;
    for (const l of input.lines) {
      const iid = itemId.get(l.itemCode)!;
      const from = warehouseId.get(l.fromWarehouse)!;
      const u = info(iid, l.unit);
      const mainQty = toMain(l.quantity, u);
      const lot = await sql<{ item_id: string; warehouse_id: string; posting_date: string; doc_no: string; lot_no: string | null; expiry: string | null }>`SELECT r.item_id::text, r.warehouse_id::text, sr.posting_date::text, sr.doc_no, r.lot_no, r.expiry_date AS expiry FROM stock_receipt_line r JOIN stock_receipt sr ON sr.stock_receipt_id = r.stock_receipt_id WHERE r.line_id = ${l.lotId}`.execute(trx.withoutPlugins());
      const found = lot.rows[0];
      if (!found || found.item_id !== iid || found.warehouse_id !== from) throw badRequest(`${l.itemCode}: phiếu nhập đã chọn không có mặt hàng này ở kho xuất, hãy chọn lại.`);
      if (found.posting_date > input.postingDate) throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} có ngày sau ngày chuyển.`);
      const il = await trx
        .insertInto('stockIssueLine')
        .values({ stockIssueId: issue.stockIssueId, sortOrder: ++n, itemId: iid, itemName: l.itemName, warehouseId: from, debitAccount: l.debitAccount || '156', creditAccount: l.creditAccount || '156', specCode: l.specCode || null, unit: l.unit, quantity: l.quantity, mainUnit: u.mainUnit, conversionRate: u.rate, conversionOperator: u.operator, mainQuantity: mainQty, statCode: l.statCode || null, extra: JSON.stringify({ offsetNo: l.offsetNo }) })
        .returning('lineId')
        .executeTakeFirstOrThrow();
      const res = await allocateFifo(trx, il.lineId, iid, from, mainQty, { layerId: l.lotId! });
      if (res.pending > 1e-9) throw badRequest(`${l.itemCode}: phiếu nhập ${found.doc_no} chỉ còn ${Math.round((mainQty - res.pending) * 10000) / 10000}.`);
      await trx.updateTable('stockIssueLine').set({ costAmount: res.amount, unitCost: Math.round((res.amount / l.quantity) * 10000) / 10000, mainUnitCost: Math.round((res.amount / mainQty) * 10000) / 10000 }).where('lineId', '=', il.lineId).execute();
      total += res.amount;
      received.push({ itemId: iid, itemName: l.itemName, warehouseId: warehouseId.get(l.toWarehouse)!, debitAccount: l.debitAccount || '156', creditAccount: null, specCode: l.specCode, unit: l.unit, quantity: l.quantity, amount: res.amount, vatAmount: totalVat(await issueVat(trx, { issueLineId: il.lineId })), lotNo: found.lot_no, expiryDate: found.expiry, transferIssueLineId: il.lineId, statCode: l.statCode });
    }
    await trx.updateTable('stockIssue').set({ totalAmount: total }).where('stockIssueId', '=', issue.stockIssueId).execute();
    await insertReceipt(trx, { receiptType: 4, docNo: input.transferNo, postingDate: input.postingDate, docDate: input.voucherDate, description: input.description, referenceNote: input.referenceNote, transferIssueId: issue.stockIssueId, createdBy: actor.user.id }, received);
    return issue.stockIssueId;
  }

  async create(input: StockTransferInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const newId = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Chuyển kho nội bộ', action: 'add', reference: `Số: ${input.transferNo}` }, trx);
      return (await this.load(trx, { ids: [newId] }))[0]!;
    });
  }

  async update(idValue: string, input: StockTransferInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(idValue) ? await this.load(trx, { ids: [idValue] }) : [];
      if (!before) throw notFound('Không tìm thấy phiếu chuyển kho.');
      const newId = await this.write(trx, input, actor, idValue);
      await this.audit.record(auditActorOf(actor), { object: 'Chuyển kho nội bộ', action: 'edit', reference: `Số: ${input.transferNo}` }, trx);
      return (await this.load(trx, { ids: [newId] }))[0]!;
    });
  }

  async remove(idValue: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [t] = /^\d+$/.test(idValue) ? await this.load(trx, { ids: [idValue] }) : [];
      if (!t) throw notFound('Không tìm thấy phiếu chuyển kho.');
      const receipt = await trx.selectFrom('stockReceipt').select('stockReceiptId').where('transferIssueId', '=', idValue).executeTakeFirst();
      if (receipt) {
        await assertReceiptNotUsed(trx, { stockReceiptId: receipt.stockReceiptId }, 'Hàng chuyển đến theo phiếu này đã được xuất, không sửa hoặc xóa được.');
        await trx.deleteFrom('stockReceipt').where('stockReceiptId', '=', receipt.stockReceiptId).execute();
      }
      await trx.deleteFrom('stockIssue').where('stockIssueId', '=', idValue).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Chuyển kho nội bộ', action: 'delete', reference: `Số: ${t.transferNo}` }, trx);
    });
  }
}
