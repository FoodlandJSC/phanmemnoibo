import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { DataVersionInterceptor } from '@/common/data-version';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryModule } from '../inventory/inventory.module';
import { LedgerModule } from '../ledger/ledger.module';
import { MasterdataModule } from '../masterdata/masterdata.module';
import { ObjectsModule } from '../objects/objects.module';
import { OpeningModule } from '../opening/opening.module';
import { PurchasingModule } from '../purchasing/purchasing.module';
import { SalesModule } from '../sales/sales.module';
import { ToolsModule } from '../tools/tools.module';
import { DashboardController, ReportsController, SalesStatsController } from './reports.controller';
import { ReportsLoader } from './reports.loader';
import { ReportsRunner } from './reports.runner';
import { ReportsService } from './reports.service';

@Module({
  imports: [CatalogModule, InventoryModule, LedgerModule, MasterdataModule, ObjectsModule, OpeningModule, PurchasingModule, SalesModule, ToolsModule],
  controllers: [ReportsController, SalesStatsController, DashboardController],
  providers: [ReportsLoader, ReportsService, ReportsRunner, { provide: APP_INTERCEPTOR, useClass: DataVersionInterceptor }],
})
export class ReportsModule {}
