import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { cashCountActual, cashCountDenominationAmount, type CashCount, type CashCountDetail, type CashReconcileRow } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, conflict, notFound } from '@/common/errors';
import { nextNumber } from '@/common/numbering';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { defaultFund } from '../inventory/funds';
import { CashVouchersService } from './cash-vouchers.service';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng định dạng.');
const str = (max = 255) => z.string().trim().max(max).default('');

export const cashCountSchema = z.object({
  countNo: z.string().trim().min(1, 'Nhập số biên bản.').max(50),
  countDate: isoDate,
  countTime: z.string().regex(/^(\d{2}:\d{2}(:\d{2})?)?$/, 'Giờ không đúng định dạng.').default(''),
  toDate: isoDate,
  currencyCode: z.string().regex(/^[A-Z]{3}$/).default('VND'),
  purpose: str(500),
  referenceNote: str(500),
  bookBalance: z.number().min(-1e15).max(1e15),
  denominations: z.array(z.object({
    id: z.string().default(''),
    denomination: z.number().gt(0, 'Mệnh giá phải lớn hơn 0.'),
    quantity: z.number().min(0, 'Số lượng không được âm.'),
    note: str(255),
  })).default([]),
  members: z.array(z.object({ id: z.string().default(''), fullName: str(), jobTitle: str(), representative: str() })).default([]),
  reason: str(500),
  conclusion: str(500),
  isResolved: z.boolean().default(false),
  adjustVoucherId: z.string().regex(/^\d+$/).nullable().default(null),
});
export type CashCountInput = z.infer<typeof cashCountSchema>;

/** Kiểm kê quỹ tiền mặt (stocktake loại CASH); mệnh giá lưu ở cột extra. */
@Injectable()
export class CashCountsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly cash: CashVouchersService,
  ) {}

  private async load(db: Pick<Db, 'selectFrom'>, id?: string): Promise<CashCount[]> {
    let q = db.selectFrom('stocktake').selectAll().where('kind', '=', 'CASH');
    if (id) q = q.where('stocktakeId', '=', id);
    const rows = await q.orderBy('countDate', 'desc').orderBy('docNo', 'desc').execute();
    return rows.map((r) => ({
      id: r.stocktakeId,
      countNo: r.docNo,
      countDate: r.countDate,
      countTime: r.countTime ?? '',
      toDate: r.countToDate,
      currencyCode: r.currencyCode,
      purpose: r.purpose ?? '',
      referenceNote: r.referenceNote ?? '',
      bookBalance: r.bookBalance ?? 0,
      denominations: (r.extra ?? []) as unknown as CashCount['denominations'],
      members: (r.members ?? []) as unknown as CashCount['members'],
      reason: r.reason ?? '',
      conclusion: r.conclusion ?? '',
      isResolved: r.isResolved,
      adjustVoucherId: r.adjustVoucherId,
    }));
  }

  private async one(db: Pick<Db, 'selectFrom'>, id: string): Promise<CashCount> {
    const found = /^\d+$/.test(id) ? (await this.load(db, id))[0] : undefined;
    if (!found) throw notFound('Không tìm thấy biên bản kiểm kê quỹ.');
    return found;
  }

  list() {
    return this.load(this.db);
  }

  async get(id: string): Promise<CashCountDetail> {
    const count = await this.one(this.db, id);
    const voucher = count.adjustVoucherId
      ? await this.db.selectFrom('cashVoucher').select('docNo').where('cashVoucherId', '=', count.adjustVoucherId).executeTakeFirst()
      : undefined;
    return { ...count, adjustVoucherNo: voucher?.docNo ?? '' };
  }

  nextNo() {
    return nextNumber(this.db, 'KKQ', 5, 0, [{ table: 'stocktake', column: 'doc_no' }]);
  }

  bookBalance(toDate: string) {
    return this.cash.balance('cash', toDate);
  }

  /** Bảng "Đối chiếu chênh lệch ghi chép giữa kế toán và thủ quỹ": mọi phiếu tiền mặt đến hết ngày. */
  async reconcile(toDate: string): Promise<CashReconcileRow[]> {
    return (await this.cash.ledger(toDate, 'cash')).map((r) => ({
      id: r.id, source: r.source, kind: r.kind, postingDate: r.postingDate, voucherNo: r.voucherNo, description: r.description, amount: r.amount,
    }));
  }

  create(input: CashCountInput, actor: Actor) {
    return this.save(null, input, actor);
  }

  async update(id: string, input: CashCountInput, actor: Actor) {
    await this.one(this.db, id);
    return this.save(id, input, actor);
  }

  private async assertVoucher(id: string) {
    const found = await this.db.selectFrom('cashVoucher').select('cashVoucherId').where('cashVoucherId', '=', id).executeTakeFirst();
    if (!found) throw badRequest('Không tìm thấy phiếu xử lý chênh lệch.');
  }

  private async save(id: string | null, input: CashCountInput, actor: Actor): Promise<CashCount> {
    if (input.countDate < input.toDate) throw badRequest('Ngày kiểm kê không được nhỏ hơn ngày "Kiểm kê đến ngày".');
    if (input.adjustVoucherId && !input.isResolved) throw badRequest('Đã có phiếu xử lý chênh lệch thì phải để "Đã xử lý chênh lệch".');
    if (input.adjustVoucherId) await this.assertVoucher(input.adjustVoucherId);
    let dup = this.db.selectFrom('stocktake').select('stocktakeId').where('kind', '=', 'CASH').where((eb) => eb(eb.fn('lower', ['docNo']), '=', input.countNo.toLowerCase()));
    if (id) dup = dup.where('stocktakeId', '!=', id);
    if (await dup.executeTakeFirst()) throw conflict(`Số "${input.countNo}" đã tồn tại.`);

    const denominations = input.denominations.map((d) => ({ ...d, amount: cashCountDenominationAmount(d) }));
    return this.db.transaction().execute(async (trx) => {
      const { fundId } = await defaultFund(trx, 'CASH');
      const values = {
        kind: 'CASH',
        docNo: input.countNo,
        countDate: input.countDate,
        countTime: input.countTime || null,
        countToDate: input.toDate,
        fundId,
        currencyCode: input.currencyCode,
        purpose: input.purpose,
        referenceNote: input.referenceNote,
        bookBalance: input.bookBalance,
        actualAmount: cashCountActual(denominations),
        extra: JSON.stringify(denominations),
        members: JSON.stringify(input.members),
        reason: input.reason,
        conclusion: input.conclusion,
        isResolved: input.isResolved,
        adjustVoucherId: input.adjustVoucherId,
      };
      let savedId = id;
      if (savedId) {
        await trx.updateTable('stocktake').set({ ...values, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('stocktakeId', '=', savedId).execute();
      } else {
        savedId = (await trx.insertInto('stocktake').values({ ...values, createdBy: actor.user.id }).returning('stocktakeId').executeTakeFirstOrThrow()).stocktakeId;
      }
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê quỹ', action: id ? 'edit' : 'add', reference: `Số: ${input.countNo}` }, trx);
      return this.one(trx, savedId);
    });
  }

  /** Gắn phiếu thu, chi vừa lập vào biên bản và đánh dấu đã xử lý chênh lệch. */
  async linkAdjustment(id: string, voucherId: string, actor: Actor): Promise<CashCount> {
    const count = await this.one(this.db, id);
    await this.assertVoucher(voucherId);
    return this.db.transaction().execute(async (trx) => {
      await trx.updateTable('stocktake').set({ adjustVoucherId: voucherId, isResolved: true, modifiedBy: actor.user.id, modifiedAt: new Date() }).where('stocktakeId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê quỹ', action: 'edit', reference: `Số: ${count.countNo}`, detail: 'Xử lý chênh lệch' }, trx);
      return this.one(trx, id);
    });
  }

  async remove(id: string, actor: Actor) {
    const count = await this.one(this.db, id);
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('stocktake').where('stocktakeId', '=', id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Kiểm kê quỹ', action: 'delete', reference: `Số: ${count.countNo}` }, trx);
    });
  }
}
