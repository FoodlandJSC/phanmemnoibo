import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator } from '@/common/creator';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { PurchaseOrdersService, purchaseOrderSchema, type PurchaseOrderInput } from './purchase-orders.service';

const listQuery = new ZodPipe(
  z.object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Từ ngày không đúng định dạng.'),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Đến ngày không đúng định dạng.'),
    status: z.string().optional(),
  }),
);

/** Đơn mua hàng. Xem cần quyền "Đơn mua hàng" mức Xem; thêm, sửa, xóa cần Toàn quyền. */
@Controller('purchase-orders')
@Permission('purchaseOrders')
export class PurchaseOrdersController {
  constructor(private readonly orders: PurchaseOrdersService) {}

  @Get()
  @WithCreator({ table: 'purchase_order', idColumn: 'purchase_order_id' })
  list(@Query(listQuery) query: { from: string; to: string; status?: string }) {
    return this.orders.list(query);
  }

  @Get('next-no')
  async nextNo() {
    return { orderNo: await this.orders.nextOrderNo() };
  }

  @Get('open-lines')
  openLines() {
    return this.orders.openLines();
  }

  @Get(':id')
  @WithCreator({ table: 'purchase_order', idColumn: 'purchase_order_id' })
  get(@Param('id') id: string) {
    return this.orders.get(id);
  }

  @Post()
  create(@Body(new ZodPipe(purchaseOrderSchema)) body: PurchaseOrderInput, @CurrentActor() actor: Actor) {
    return this.orders.create(body, actor);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body(new ZodPipe(purchaseOrderSchema)) body: PurchaseOrderInput, @CurrentActor() actor: Actor) {
    return this.orders.update(id, body, actor);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string, @CurrentActor() actor: Actor) {
    await this.orders.remove(id, actor);
  }
}
