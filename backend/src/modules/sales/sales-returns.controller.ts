import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator } from '@/common/creator';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ownDocsOf } from '@/common/ownership';
import { ZodPipe } from '@/common/zod.pipe';
import { SalesReturnsService, salesReturnSchema, type SalesReturnInput } from './sales-returns.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const range = new ZodPipe(z.object({ from: date, to: date }));
const sourceQuery = new ZodPipe(z.object({ type: z.coerce.number().pipe(z.union([z.literal(1), z.literal(2), z.literal(3)])), exceptId: z.string().optional() }));

/** Hàng bán bị trả lại. Xem cần mức Xem, ghi cần Toàn quyền "Hàng bán bị trả lại". */
@Controller('sales-returns')
@Permission('salesReturns')
export class SalesReturnsController {
  constructor(private readonly returns: SalesReturnsService) {}
  @WithCreator({ table: 'sales_return', idColumn: 'sales_return_id' }) @Get() list(@Query(range) q: { from: string; to: string }, @CurrentActor() actor: Actor) { return this.returns.list(q, ownDocsOf(actor)); }
  @Get('next-numbers') nextNumbers() { return this.returns.nextNumbers(); }
  @Get('sources') sources(@Query(sourceQuery) q: { type: 1 | 2 | 3; exceptId?: string }, @CurrentActor() actor: Actor) { return this.returns.sources(q.type, q.exceptId, ownDocsOf(actor)); }
  @Get('sold-issues') soldIssues(@CurrentActor() actor: Actor) { return this.returns.soldIssues(ownDocsOf(actor)); }
  @WithCreator({ table: 'sales_return', idColumn: 'sales_return_id' }) @Get(':id') get(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.returns.get(id, ownDocsOf(actor)); }
  @Post() create(@Body(new ZodPipe(salesReturnSchema)) body: SalesReturnInput, @CurrentActor() actor: Actor) { return this.returns.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(salesReturnSchema)) body: SalesReturnInput, @CurrentActor() actor: Actor) { return this.returns.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.returns.remove(id, actor); }
}
