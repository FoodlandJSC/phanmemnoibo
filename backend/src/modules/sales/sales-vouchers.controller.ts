import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator } from '@/common/creator';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ownDocsOf } from '@/common/ownership';
import { ZodPipe } from '@/common/zod.pipe';
import { SalesVouchersService, salesVoucherSchema, type SalesVoucherInput } from './sales-vouchers.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const range = new ZodPipe(z.object({ from: date, to: date }));
const allocations = new ZodPipe(z.object({ allocations: z.array(z.object({ voucherId: z.string(), lineId: z.string(), lotId: z.string().regex(/^\d+$/), quantity: z.number() })) }));

/** Chứng từ bán hàng (kèm phiếu xuất kho, phiếu thu). Xem cần mức Xem, ghi cần Toàn quyền "Chứng từ bán hàng". */
@Controller('sales-vouchers')
@Permission('salesVouchers')
export class SalesVouchersController {
  constructor(private readonly vouchers: SalesVouchersService) {}

  @Get() @WithCreator({ table: 'sales_voucher', idColumn: 'sales_voucher_id' }) list(@Query(range) q: { from: string; to: string }, @CurrentActor() actor: Actor) { return this.vouchers.list(q, ownDocsOf(actor)); }
  @Get('next-numbers') nextNumbers() { return this.vouchers.nextNumbers(); }
  @Get('pending-issue') pendingIssue(@CurrentActor() actor: Actor) { return this.vouchers.pendingIssue(ownDocsOf(actor)); }
  @Get('customer-prices/:customerId') customerPrices(@Param('customerId') customerId: string, @CurrentActor() actor: Actor) { return this.vouchers.customerPrices(customerId, actor); }
  @Get('available-lots/:itemId') availableLots(@Param('itemId') itemId: string, @Query('exceptVoucherId') except?: string, @Query('exceptKind') kind?: string) { return this.vouchers.availableLots(itemId, except, kind); }
  @Get(':id') @WithCreator({ table: 'sales_voucher', idColumn: 'sales_voucher_id' }) get(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.vouchers.get(id, ownDocsOf(actor)); }
  @Post() create(@Body(new ZodPipe(salesVoucherSchema)) body: SalesVoucherInput, @CurrentActor() actor: Actor) { return this.vouchers.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(salesVoucherSchema)) body: SalesVoucherInput, @CurrentActor() actor: Actor) { return this.vouchers.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.vouchers.remove(id, actor); }
}

/** Chờ hàng về: gán phiếu nhập cho dòng đã xuất khi chưa có hàng. Cần quyền "Chờ hàng về". */
@Controller('waiting')
@Permission('waiting')
export class WaitingController {
  constructor(private readonly vouchers: SalesVouchersService) {}

  @Get() list(@CurrentActor() actor: Actor) { return this.vouchers.waiting(ownDocsOf(actor)); }
  @Get('allocated-from/:receiptNo') allocatedFrom(@Param('receiptNo') receiptNo: string, @CurrentActor() actor: Actor) { return this.vouchers.allocatedFrom(receiptNo, ownDocsOf(actor)); }
  @Post('allocate') @HttpCode(204) async allocate(@Body(allocations) body: { allocations: { voucherId: string; lineId: string; lotId: string; quantity: number }[] }, @CurrentActor() actor: Actor) { await this.vouchers.allocate(body.allocations, actor); }
  @Post('unallocate/:receiptNo') @HttpCode(204) async unallocate(@Param('receiptNo') receiptNo: string, @CurrentActor() actor: Actor) { await this.vouchers.unallocate(receiptNo, actor); }
}
