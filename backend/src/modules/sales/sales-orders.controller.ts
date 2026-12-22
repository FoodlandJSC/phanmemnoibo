import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator } from '@/common/creator';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ownDocsOf } from '@/common/ownership';
import { ZodPipe } from '@/common/zod.pipe';
import { SalesOrdersService, salesOrderSchema, type SalesOrderInput } from './sales-orders.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const range = new ZodPipe(z.object({ from: date, to: date }));

/** Đơn đặt hàng của khách. Xem cần mức Xem, ghi cần Toàn quyền "Đơn đặt hàng". */
@Controller('sales-orders')
@Permission('salesOrders')
export class SalesOrdersController {
  constructor(private readonly orders: SalesOrdersService) {}
  @WithCreator({ table: 'sales_order', idColumn: 'sales_order_id' }) @Get() list(@Query(range) q: { from: string; to: string }, @CurrentActor() actor: Actor) { return this.orders.list(q, ownDocsOf(actor)); }
  @Get('next-no') async nextNo() { return { no: await this.orders.nextNo() }; }
  @Get('open-lines') openLines(@CurrentActor() actor: Actor) { return this.orders.openLines(ownDocsOf(actor)); }
  @Get('quote-lines') quoteLines(@CurrentActor() actor: Actor) { return this.orders.quoteLines(ownDocsOf(actor)); }
  @Get(':id/history') history(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.orders.history(id, ownDocsOf(actor)); }
  @WithCreator({ table: 'sales_order', idColumn: 'sales_order_id' }) @Get(':id') get(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.orders.get(id, ownDocsOf(actor)); }
  @Post() create(@Body(new ZodPipe(salesOrderSchema)) body: SalesOrderInput, @CurrentActor() actor: Actor) { return this.orders.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(salesOrderSchema)) body: SalesOrderInput, @CurrentActor() actor: Actor) { return this.orders.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.orders.remove(id, actor); }
}
