import { Injectable } from '@nestjs/common';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { computeQuotationLine, computeQuotationTotals, type QuotationLine } from '@foodland/shared';
import { changed } from '@/common/audit-diff';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { assertOwnCustomer, ownDocsOf } from '@/common/ownership';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { forgetQuotationPrices, rememberPrices } from '../inventory/customer-prices';
import { groupBy } from '@/common/group';

type Trx = Transaction<DB>;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');

const lineSchema = z.object({
  id: z.string().optional(),
  itemCode: z.string().trim().min(1, 'Chọn mã hàng cho từng dòng.'),
  itemName: z.string().trim().max(500).default(''),
  isPromotion: z.boolean().default(false),
  unit: z.string().trim().min(1, 'Chọn đơn vị tính cho từng dòng.').max(50),
  quantity: z.number({ error: 'Số lượng phải là số.' }).gt(0, 'Số lượng phải lớn hơn 0.').max(1e12),
  unitPrice: z.number({ error: 'Đơn giá phải là số.' }).min(0, 'Đơn giá không được âm.').max(1e15).default(0),
  discountRate: z.number().min(0, 'Tỷ lệ chiết khấu từ 0 đến 100%.').max(100, 'Tỷ lệ chiết khấu từ 0 đến 100%.').default(0),
  vatRate: z.number().min(0).max(100).default(0),
});

export const quotationSchema = z.object({
  quoteNo: z.string().trim().min(1, 'Nhập số báo giá.').max(50),
  quoteDate: isoDate,
  validUntil: isoDate.nullable().default(null),
  customerId: z.string().regex(/^\d+$/, 'Chọn khách hàng.'),
  customerName: z.string().trim().max(255).default(''),
  address: z.string().trim().max(500).default(''),
  taxCode: z.string().trim().max(20).default(''),
  contactName: z.string().trim().max(255).default(''),
  note: z.string().trim().max(500).default(''),
  salesPersonId: z.string().regex(/^\d+$/).nullable().default(null),
  referenceNote: z.string().trim().max(500).default(''),
  currencyCode: z.string().regex(/^[A-Z]{3}$/, 'Loại tiền không hợp lệ.').default('VND'),
  exchangeRate: z.number().gt(0, 'Tỷ giá phải lớn hơn 0.').default(1),
  lines: z.array(lineSchema).min(1, 'Nhập ít nhất một dòng hàng.'),
});
export type QuotationInput = z.infer<typeof quotationSchema>;

@Injectable()
export class QuotationsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async load(db: Db | Trx, where: { ids?: string[]; from?: string; to?: string; owner?: string | null }) {
    let query = db.selectFrom('quotation as q').leftJoin('accountObject as c', 'c.accountObjectId', 'q.accountObjectId').selectAll('q').select('c.objectCode as customerCode');
    if (where.ids) query = query.where('q.quotationId', 'in', where.ids);
    if (where.owner) query = query.where('q.createdBy', '=', where.owner);
    if (where.from) query = query.where('q.quotationDate', '>=', where.from);
    if (where.to) query = query.where('q.quotationDate', '<=', where.to);
    const quotes = await query.orderBy('q.quotationDate', 'desc').orderBy('q.quotationNo', 'desc').execute();
    if (quotes.length === 0) return [];
    const lines = await db
      .selectFrom('quotationLine as l')
      .innerJoin('item as i', 'i.itemId', 'l.itemId')
      .selectAll('l')
      .select('i.itemCode as itemCode')
      .where('l.quotationId', 'in', quotes.map((q) => q.quotationId))
      .orderBy('l.sortOrder')
      .execute();
    const linesOf = groupBy(lines, (l) => l.quotationId);
    return quotes.map((q) => ({
      id: q.quotationId,
      quoteNo: q.quotationNo,
      quoteDate: q.quotationDate,
      validUntil: q.validUntil,
      customerId: q.accountObjectId,
      customerCode: q.customerCode ?? '',
      customerName: q.customerName ?? '',
      address: q.address ?? '',
      taxCode: q.taxCode ?? '',
      contactName: q.contactName ?? '',
      note: q.description ?? '',
      salesPersonId: q.employeeId,
      referenceNote: q.referenceNote ?? '',
      currencyCode: q.currencyCode,
      exchangeRate: q.exchangeRate,
      lines: (linesOf.get(q.quotationId) ?? [])
        .map((l) =>
          computeQuotationLine({
            id: l.lineId, itemId: l.itemId, itemCode: l.itemCode, itemName: l.itemName, isPromotion: l.isPromotion, unit: l.unit, quantity: l.quantity,
            unitPrice: l.unitPriceOc, amount: 0, discountRate: l.discountRate, discountAmount: 0, vatRate: l.vatRate ?? 0, vatAmount: 0,
          }),
        ),
    }));
  }

  list(params: { from: string; to: string }, owner: string | null = null) {
    return this.load(this.db, { ...params, owner });
  }

  async get(id: string, owner: string | null = null) {
    const [quote] = /^\d+$/.test(id) ? await this.load(this.db, { ids: [id], owner }) : [];
    if (!quote) throw notFound('Không tìm thấy báo giá.');
    return quote;
  }

  async nextNo() {
    const rows = await this.db.selectFrom('quotation').select('quotationNo').where('quotationNo', '~', '^BG[0-9]+$').execute();
    const max = Math.max(3000, ...rows.map((r) => Number(r.quotationNo.slice(2))));
    return `BG${String(max + 1).padStart(4, '0')}`;
  }

  private async write(trx: Trx, input: QuotationInput, actor: Actor, id: string | null) {
    if (input.validUntil && input.validUntil < input.quoteDate) throw badRequest('Hiệu lực đến không được trước ngày báo giá.');
    const dup = await trx.selectFrom('quotation').select('quotationId').where(sql<boolean>`lower(quotation_no) = ${input.quoteNo.toLocaleLowerCase('vi')}`).$if(!!id, (q) => q.where('quotationId', '<>', id!)).executeTakeFirst();
    if (dup) throw conflict(`Số báo giá "${input.quoteNo}" đã tồn tại.`);
    const customer = await trx.selectFrom('accountObject').select('isCustomer').where('accountObjectId', '=', input.customerId).executeTakeFirst();
    if (!customer?.isCustomer) throw badRequest('Khách hàng không còn tồn tại trong danh mục.');
    await assertOwnCustomer(trx, actor, input.customerId);
    // [XÁC NHẬN 21/12/2026] Các ô đánh dấu * trên form không được để trống.
    if (!input.salesPersonId) throw badRequest('Chọn NV bán hàng.');
    if (input.salesPersonId) {
      const emp = await trx.selectFrom('accountObject').select('isEmployee').where('accountObjectId', '=', input.salesPersonId).executeTakeFirst();
      if (!emp?.isEmployee) throw badRequest('NV bán hàng phải là nhân viên đang có trong danh mục.');
    }
    const codes = [...new Set(input.lines.map((l) => l.itemCode))];
    const items = await trx.selectFrom('item').select(['itemId', 'itemCode']).where('itemCode', 'in', codes).execute();
    const itemId = new Map(items.map((i) => [i.itemCode, i.itemId]));
    const missing = codes.filter((c) => !itemId.has(c));
    if (missing.length) throw badRequest(`Mã hàng không còn tồn tại: ${missing.join(', ')}.`);

    const lines = input.lines.map((l) => computeQuotationLine({ ...l, id: l.id ?? '', itemId: itemId.get(l.itemCode)!, amount: 0, discountAmount: 0, vatAmount: 0 } as QuotationLine));
    const totals = computeQuotationTotals(lines);
    const rate = input.exchangeRate;
    const vnd = (oc: number) => Math.round(oc * rate);
    const values = {
      quotationNo: input.quoteNo,
      quotationDate: input.quoteDate,
      validUntil: input.validUntil,
      accountObjectId: input.customerId,
      customerName: input.customerName || null,
      address: input.address || null,
      taxCode: input.taxCode || null,
      contactName: input.contactName || null,
      employeeId: input.salesPersonId,
      description: input.note || null,
      referenceNote: input.referenceNote || null,
      currencyCode: input.currencyCode,
      exchangeRate: rate,
      totalAmountOc: totals.goodsAmount,
      totalAmount: vnd(totals.goodsAmount),
      totalDiscountOc: totals.discountAmount,
      totalDiscount: vnd(totals.discountAmount),
      totalVatOc: totals.vatAmount,
      totalVat: vnd(totals.vatAmount),
      totalPaymentOc: totals.payableAmount,
      totalPayment: vnd(totals.payableAmount),
    };
    let quoteId = id;
    if (id) {
      await trx.updateTable('quotation').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('quotationId', '=', id).execute();
      // Dòng báo giá có thể được đơn đặt hàng trỏ tới nên không xóa hàng loạt: bỏ các dòng đã hết trong báo giá mới.
      await trx.deleteFrom('quotationLine').where('quotationId', '=', id).execute().catch(() => {
        throw conflict('Báo giá đã được dùng để lập đơn đặt hàng, không xóa hoặc thay được các dòng hàng.');
      });
    } else {
      quoteId = (await trx.insertInto('quotation').values({ ...values, createdBy: actor.user.id }).returning('quotationId').executeTakeFirstOrThrow()).quotationId;
    }
    await trx
      .insertInto('quotationLine')
      .values(
        lines.map((l, index) => ({
          quotationId: quoteId!, sortOrder: index + 1, itemId: l.itemId, itemName: l.itemName, unit: l.unit, quantity: l.quantity, unitPriceOc: l.unitPrice,
          amountOc: l.amount, amount: l.amount, discountRate: l.discountRate, discountAmountOc: l.discountAmount, discountAmount: l.discountAmount,
          vatRate: l.vatRate, vatAmountOc: l.vatAmount, vatAmount: l.vatAmount, isPromotion: l.isPromotion,
        })),
      )
      .execute();
    // Giá đã báo cho khách: ghi sau thắng (cùng bảng customer_price với giá bán).
    await trx.deleteFrom('customerPrice').where('source', '=', 'QUOTATION').where('sourceDocNo', '=', input.quoteNo).execute();
    const units = await trx.selectFrom('item').select(['itemId', 'mainUnit']).where('itemId', 'in', lines.map((l) => l.itemId)).execute();
    const main = new Map(units.map((u) => [u.itemId, u.mainUnit]));
    await rememberPrices(trx, 'QUOTATION', input.quoteNo, input.customerId, actor.user.id, lines.map((l) => ({ itemId: l.itemId, unit: l.unit, mainUnit: main.get(l.itemId) ?? l.unit, unitPrice: l.unitPrice, isPromotion: l.isPromotion })));
    return quoteId!;
  }

  async create(input: QuotationInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const id = await this.write(trx, input, actor, null);
      await this.audit.record(auditActorOf(actor), { object: 'Báo giá', action: 'add', reference: `Số: ${input.quoteNo}` }, trx);
      return (await this.load(trx, { ids: [id] }))[0]!;
    });
  }

  async update(id: string, input: QuotationInput, actor: Actor) {
    return this.db.transaction().execute(async (trx) => {
      const [before] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id], owner: ownDocsOf(actor) }) : [];
      if (!before) throw notFound('Không tìm thấy báo giá.');
      await this.write(trx, input, actor, id);
      const after = (await this.load(trx, { ids: [id] }))[0]!;
      const labels: Record<string, string> = { quoteNo: 'Số báo giá', quoteDate: 'Ngày báo giá', validUntil: 'Hiệu lực đến', customerName: 'Khách hàng', note: 'Ghi chú', currencyCode: 'Loại tiền' };
      const a = before as Record<string, unknown>;
      const b = after as Record<string, unknown>;
      const lines = Object.keys(labels).filter((k) => String(a[k] ?? '') !== String(b[k] ?? '')).map((k) => `- ${changed(labels[k]!, a[k], b[k])}`);
      const strip = (q: typeof before) => q.lines.map(({ id: _id, ...l }) => l);
      if (JSON.stringify(strip(before)) !== JSON.stringify(strip(after))) lines.push('- Đã sửa các dòng hàng.');
      await this.audit.record(auditActorOf(actor), { object: 'Báo giá', action: 'edit', reference: `Số: ${input.quoteNo}`, detail: lines.join('\n') || undefined }, trx);
      return after;
    });
  }

  async remove(id: string, actor: Actor) {
    await this.db.transaction().execute(async (trx) => {
      const [quote] = /^\d+$/.test(id) ? await this.load(trx, { ids: [id], owner: ownDocsOf(actor) }) : [];
      if (!quote) throw notFound('Không tìm thấy báo giá.');
      const used = await trx.selectFrom('salesOrder').select('salesOrderId').where('quotationId', '=', id).executeTakeFirst();
      if (used) throw conflict('Báo giá đã được dùng để lập đơn đặt hàng, không thể xóa.');
      await trx.deleteFrom('quotation').where('quotationId', '=', id).execute();
      await forgetQuotationPrices(trx, quote.quoteNo);
      await this.audit.record(auditActorOf(actor), { object: 'Báo giá', action: 'delete', reference: `Số: ${quote.quoteNo}` }, trx);
    });
  }
}
