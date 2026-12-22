import { Module } from '@nestjs/common';
import { StockController } from './stock.controller';
import { StockQueryService } from './stock-query.service';
import { StockCountsService } from './stock-counts.service';
import { StockCountsController, StockIssuesController, StockTransfersController, StockVouchersController } from './stock-vouchers.controller';
import { StockTransfersService } from './stock-transfers.service';
import { StockVouchersService } from './stock-vouchers.service';

@Module({
  controllers: [StockController, StockVouchersController, StockIssuesController, StockTransfersController, StockCountsController],
  providers: [StockQueryService, StockCountsService, StockVouchersService, StockTransfersService],
  exports: [StockQueryService, StockCountsService, StockVouchersService, StockTransfersService],
})
export class InventoryModule {}
