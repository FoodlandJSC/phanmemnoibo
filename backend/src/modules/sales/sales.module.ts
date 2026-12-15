import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { QuotationsController } from './quotations.controller';
import { QuotationsService } from './quotations.service';
import { SalesOrdersController } from './sales-orders.controller';
import { SalesOrdersService } from './sales-orders.service';
import { SalesReturnsController } from './sales-returns.controller';
import { SalesReturnsService } from './sales-returns.service';
import { SalesVouchersController, WaitingController } from './sales-vouchers.controller';
import { SalesVouchersService } from './sales-vouchers.service';

@Module({
  imports: [InventoryModule],
  controllers: [QuotationsController, SalesOrdersController, SalesReturnsController, SalesVouchersController, WaitingController],
  providers: [QuotationsService, SalesOrdersService, SalesReturnsService, SalesVouchersService],
  exports: [QuotationsService, SalesOrdersService, SalesReturnsService, SalesVouchersService],
})
export class SalesModule {}
