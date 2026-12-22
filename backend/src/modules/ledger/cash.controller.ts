import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator, type CreatorSource } from '@/common/creator';
import { z } from 'zod';
import { levelOf, type FunctionKey } from '@foodland/shared';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { forbidden } from '@/common/errors';
import { ZodPipe } from '@/common/zod.pipe';
import { CashCountsService, cashCountSchema, type CashCountInput } from './cash-counts.service';
import { CashVouchersService, cashVoucherSchema, payLiabilitiesSchema, settleBatchSchema, settleSchema, transferSchema, type CashVoucherInput, type PayLiabilitiesInput, type SettleBatchInput, type SettleInput, type TransferInput } from './cash-vouchers.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const method = z.enum(['cash', 'bank']);
const kind = z.enum(['receipt', 'payment']);
const fnOf = (m: 'cash' | 'bank'): FunctionKey => (m === 'cash' ? 'cash' : 'bank');
/** Tiền mặt cần quyền "Quỹ", tiền gửi cần quyền "Ngân hàng" (xem: Xem; ghi: Toàn quyền). */
function need(actor: Actor, m: 'cash' | 'bank', level: 'view' | 'full') {
  const have = levelOf(actor.role, fnOf(m));
  if (level === 'full' ? have !== 'full' : have === 'none') throw forbidden();
}
const needAny = (actor: Actor) => {
  if (levelOf(actor.role, 'cash') === 'none' && levelOf(actor.role, 'bank') === 'none') throw forbidden();
};

const listQuery = new ZodPipe(z.object({ from: date, to: date, method, bankAccountId: z.string().optional() }));
const balanceQuery = new ZodPipe(z.object({ method, asOf: date.optional(), bankAccountId: z.string().optional() }));
const numberQuery = new ZodPipe(z.object({ kind, method: method.default('cash'), bankPayMethod: z.enum(['transfer', 'cheque', 'chequeCash']).optional() }));
const settleQuery = new ZodPipe(z.object({ kind, partnerId: z.string().optional(), asOf: date, from: date.optional(), to: date.optional() }));
const ledgerQuery = new ZodPipe(z.object({ asOf: date, method: method.optional() }));
const liabilityQuery = new ZodPipe(z.object({ kind: z.enum(['tax', 'insurance']) }));

/** Danh sách thu chi gộp cả phiếu lập từ chứng từ bán, mua, trả lại: mỗi nguồn nằm ở một bảng riêng. */
const CASH_SOURCES: Record<string, CreatorSource> = {
  cash: { table: 'cash_voucher', idColumn: 'cash_voucher_id' },
  bankTransfer: { table: 'cash_voucher', idColumn: 'cash_voucher_id' },
  salesVoucher: { table: 'sales_voucher', idColumn: 'sales_voucher_id' },
  purchaseVoucher: { table: 'purchase_voucher', idColumn: 'purchase_voucher_id' },
  salesReturn: { table: 'sales_return', idColumn: 'sales_return_id' },
  purchaseReturn: { table: 'purchase_return', idColumn: 'purchase_return_id' },
};

/** Phiếu thu, chi tiền mặt và tiền gửi; sổ quỹ. */
@Controller('cash')
export class CashController {
  constructor(private readonly cash: CashVouchersService) {}

  @Get()
  @WithCreator((row) => CASH_SOURCES[String(row.source)] ?? null)
  list(@Query(listQuery) q: { from: string; to: string; method: 'cash' | 'bank'; bankAccountId?: string }, @CurrentActor() actor: Actor) { need(actor, q.method, 'view'); return this.cash.list(q); }
  @Get('balance') async balance(@Query(balanceQuery) q: { method: 'cash' | 'bank'; asOf?: string; bankAccountId?: string }, @CurrentActor() actor: Actor) { need(actor, q.method, 'view'); return { balance: await this.cash.balance(q.method, q.asOf, q.bankAccountId) }; }
  @Get('ledger') ledger(@Query(ledgerQuery) q: { asOf: string; method?: 'cash' | 'bank' }, @CurrentActor() actor: Actor) { needAny(actor); return this.cash.ledger(q.asOf, q.method); }
  @Get('next-number') async nextNumber(@Query(numberQuery) q: { kind: 'receipt' | 'payment'; method: 'cash' | 'bank'; bankPayMethod?: 'transfer' | 'cheque' | 'chequeCash' }, @CurrentActor() actor: Actor) { need(actor, q.method, 'view'); return { no: await this.cash.nextNumber(q.kind, q.method, q.bankPayMethod ?? null) }; }
  @Get('settle-docs') settleDocs(@Query(settleQuery) q: { kind: 'receipt' | 'payment'; partnerId?: string; asOf: string; from?: string; to?: string }, @CurrentActor() actor: Actor) { needAny(actor); return this.cash.settleDocs(q.kind, q.partnerId ?? null, q.asOf, q.from && q.to ? { from: q.from, to: q.to } : undefined); }
  @Get('liabilities') liabilities(@Query(liabilityQuery) q: { kind: 'tax' | 'insurance' }, @CurrentActor() actor: Actor) { needAny(actor); return this.cash.liabilities(q.kind); }
  @Get('import-tax-docs') importTaxDocs(@CurrentActor() actor: Actor) { needAny(actor); return this.cash.importTaxDocs(); }
  @Post('settle') settle(@Body(new ZodPipe(settleSchema)) b: SettleInput, @CurrentActor() actor: Actor) { need(actor, b.method, 'full'); return this.cash.settle(b, actor); }
  @Post('settle-batch') settleBatch(@Body(new ZodPipe(settleBatchSchema)) b: SettleBatchInput, @CurrentActor() actor: Actor) { need(actor, b.method, 'full'); return this.cash.settleBatch(b, actor); }
  @Post('pay-liabilities') payLiabilities(@Body(new ZodPipe(payLiabilitiesSchema)) b: PayLiabilitiesInput, @CurrentActor() actor: Actor) { need(actor, b.method, 'full'); return this.cash.payLiabilities(b, actor); }
  @Get(':id') @WithCreator({ table: 'cash_voucher', idColumn: 'cash_voucher_id' }) async get(@Param('id') id: string, @CurrentActor() actor: Actor) { const v = await this.cash.get(id); need(actor, v.method, 'view'); return v; }
  @Post() create(@Body(new ZodPipe(cashVoucherSchema)) b: CashVoucherInput, @CurrentActor() actor: Actor) { need(actor, b.method, 'full'); return this.cash.create(b, actor); }
  @Put(':id') async update(@Param('id') id: string, @Body(new ZodPipe(cashVoucherSchema)) b: CashVoucherInput, @CurrentActor() actor: Actor) { need(actor, b.method, 'full'); need(actor, (await this.cash.get(id)).method, 'full'); return this.cash.update(id, b, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { need(actor, (await this.cash.get(id)).method, 'full'); await this.cash.remove(id, actor); }
}

/** Chuyển tiền nội bộ giữa hai tài khoản ngân hàng. Cần quyền "Ngân hàng". */
@Controller('bank-transfers')
export class BankTransfersController {
  constructor(private readonly cash: CashVouchersService) {}
  @Get('next-no') async nextNo(@CurrentActor() actor: Actor) { need(actor, 'bank', 'view'); return { no: await this.cash.transferNextNo() }; }
  @Get(':id') get(@Param('id') id: string, @CurrentActor() actor: Actor) { need(actor, 'bank', 'view'); return this.cash.getTransfer(id); }
  @Post() create(@Body(new ZodPipe(transferSchema)) b: TransferInput, @CurrentActor() actor: Actor) { need(actor, 'bank', 'full'); return this.cash.createTransfer(b, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(transferSchema)) b: TransferInput, @CurrentActor() actor: Actor) { need(actor, 'bank', 'full'); return this.cash.updateTransfer(id, b, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { need(actor, 'bank', 'full'); await this.cash.removeTransfer(id, actor); }
}

const toDateQuery = new ZodPipe(z.object({ toDate: date }));

/** Kiểm kê quỹ tiền mặt. Cần quyền "Quỹ". */
@Controller('cash-counts')
@Permission('cash')
export class CashCountsController {
  constructor(private readonly counts: CashCountsService) {}
  @Get() list() { return this.counts.list(); }
  @Get('next-no') async nextNo() { return { no: await this.counts.nextNo() }; }
  @Get('book-balance') async bookBalance(@Query(toDateQuery) q: { toDate: string }) { return { balance: await this.counts.bookBalance(q.toDate) }; }
  @Get('reconcile') reconcile(@Query(toDateQuery) q: { toDate: string }) { return this.counts.reconcile(q.toDate); }
  @Get(':id') get(@Param('id') id: string) { return this.counts.get(id); }
  @Post() create(@Body(new ZodPipe(cashCountSchema)) b: CashCountInput, @CurrentActor() actor: Actor) { return this.counts.create(b, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(cashCountSchema)) b: CashCountInput, @CurrentActor() actor: Actor) { return this.counts.update(id, b, actor); }
  @Put(':id/adjustment') adjust(@Param('id') id: string, @Body(new ZodPipe(z.object({ voucherId: z.string().regex(/^\d+$/) }))) b: { voucherId: string }, @CurrentActor() actor: Actor) { return this.counts.linkAdjustment(id, b.voucherId, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.counts.remove(id, actor); }
}
