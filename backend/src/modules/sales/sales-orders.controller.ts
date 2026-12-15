import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { SalesOrdersService, salesOrderSchema, type SalesOrderInput } from './sales-orders.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const range = new ZodPipe(z.object({ from: date, to: date }));

/** Đơn đặt hàng của khách. Xem cần mức Xem, ghi cần Toàn quyền "Đơn đặt hàng". */
@Controller('sales-orders')
@Permission('salesOrders')
export class SalesOrdersController {
  constructor(private readonly orders: SalesOrdersService) {}
  @Get() list(@Query(range) q: { from: string; to: string }) { return this.orders.list(q); }
  @Get('next-no') async nextNo() { return { no: await this.orders.nextNo() }; }
  @Get('open-lines') openLines() { return this.orders.openLines(); }
  @Get('quote-lines') quoteLines() { return this.orders.quoteLines(); }
  @Get(':id') get(@Param('id') id: string) { return this.orders.get(id); }
  @Post() create(@Body(new ZodPipe(salesOrderSchema)) body: SalesOrderInput, @CurrentActor() actor: Actor) { return this.orders.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(salesOrderSchema)) body: SalesOrderInput, @CurrentActor() actor: Actor) { return this.orders.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.orders.remove(id, actor); }
}
