import { Module } from '@nestjs/common';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchaseReturnsController } from './purchase-returns.controller';
import { PurchaseReturnsService } from './purchase-returns.service';
import { PurchaseVouchersController } from './purchase-vouchers.controller';
import { PurchaseVouchersService } from './purchase-vouchers.service';

@Module({
  controllers: [PurchaseOrdersController, PurchaseReturnsController, PurchaseVouchersController],
  providers: [PurchaseOrdersService, PurchaseReturnsService, PurchaseVouchersService],
  exports: [PurchaseOrdersService, PurchaseReturnsService, PurchaseVouchersService],
})
export class PurchasingModule {}
