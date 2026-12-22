import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator } from '@/common/creator';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { PurchaseReturnsService, purchaseReturnSchema, type PurchaseReturnInput } from './purchase-returns.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const range = new ZodPipe(z.object({ from: date, to: date }));
const sourceQuery = new ZodPipe(z.object({ stockOut: z.enum(['true', 'false']).default('false'), exceptId: z.string().optional() }));

/** Trả lại hàng mua. Xem cần mức Xem, ghi cần Toàn quyền "Trả lại hàng mua". */
@Controller('purchase-returns')
@Permission('purchaseReturns')
export class PurchaseReturnsController {
  constructor(private readonly returns: PurchaseReturnsService) {}
  @WithCreator({ table: 'purchase_return', idColumn: 'purchase_return_id' }) @Get() list(@Query(range) q: { from: string; to: string }) { return this.returns.list(q); }
  @Get('next-numbers') nextNumbers() { return this.returns.nextNumbers(); }
  @Get('sources') sources(@Query(sourceQuery) q: { stockOut: 'true' | 'false'; exceptId?: string }) { return this.returns.sources(q.stockOut === 'true', q.exceptId); }
  @WithCreator({ table: 'purchase_return', idColumn: 'purchase_return_id' }) @Get(':id') get(@Param('id') id: string) { return this.returns.get(id); }
  @Post() create(@Body(new ZodPipe(purchaseReturnSchema)) body: PurchaseReturnInput, @CurrentActor() actor: Actor) { return this.returns.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(purchaseReturnSchema)) body: PurchaseReturnInput, @CurrentActor() actor: Actor) { return this.returns.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.returns.remove(id, actor); }
}
