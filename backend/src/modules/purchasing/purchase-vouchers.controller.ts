import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator } from '@/common/creator';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { PurchaseVouchersService, purchaseVoucherSchema, type PurchaseVoucherInput } from './purchase-vouchers.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const listQuery = new ZodPipe(z.object({ from: date, to: date }));
const costQuery = new ZodPipe(
  z.object({
    from: date.optional(),
    to: date.optional(),
    supplierId: z.string().regex(/^\d+$/).optional(),
    ids: z.string().optional(),
    exceptVoucherId: z.string().optional(),
  }),
);

/** Chứng từ mua hàng (kèm phiếu nhập kho, phiếu chi). Xem cần mức Xem, ghi cần Toàn quyền "Chứng từ mua hàng". */
@Controller('purchase-vouchers')
@Permission('purchaseVouchers')
export class PurchaseVouchersController {
  constructor(private readonly vouchers: PurchaseVouchersService) {}

  @WithCreator({ table: 'purchase_voucher', idColumn: 'purchase_voucher_id' }) @Get() list(@Query(listQuery) q: { from: string; to: string }) { return this.vouchers.list(q); }
  @Get('next-numbers') nextNumbers() { return this.vouchers.nextNumbers(); }
  @Get('cost-vouchers')
  costVouchers(@Query(costQuery) q: { from?: string; to?: string; supplierId?: string; ids?: string; exceptVoucherId?: string }) {
    return this.vouchers.costVouchers({ ...q, ids: q.ids ? q.ids.split(',').filter(Boolean) : undefined });
  }
  @WithCreator({ table: 'purchase_voucher', idColumn: 'purchase_voucher_id' }) @Get(':id') get(@Param('id') id: string) { return this.vouchers.get(id); }
  @Post() create(@Body(new ZodPipe(purchaseVoucherSchema)) body: PurchaseVoucherInput, @CurrentActor() actor: Actor) { return this.vouchers.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(purchaseVoucherSchema)) body: PurchaseVoucherInput, @CurrentActor() actor: Actor) { return this.vouchers.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.vouchers.remove(id, actor); }
}
