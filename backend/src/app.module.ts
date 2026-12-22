import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ObjectsModule } from './modules/objects/objects.module';
import { AccountModule } from './modules/account/account.module';
import { ReferencesModule } from './modules/references/references.module';
import { ToolsModule } from './modules/tools/tools.module';
import { ReportsModule } from './modules/reports/reports.module';
import { DeliveryModule } from './modules/delivery/delivery.module';
import { ImportModule } from './modules/import/import.module';
import { MonitorModule } from './modules/monitor/monitor.module';
import { LedgerModule } from './modules/ledger/ledger.module';
import { OpeningModule } from './modules/opening/opening.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { MasterdataModule } from './modules/masterdata/masterdata.module';
import { PurchasingModule } from './modules/purchasing/purchasing.module';
import { SalesModule } from './modules/sales/sales.module';
import { SettingsModule } from './modules/settings/settings.module';
import { HealthController } from './modules/health.controller';
import { RolesModule } from './modules/roles/roles.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [MonitorModule, DbModule, AuditModule, AuthModule, RolesModule, UsersModule, CatalogModule, ObjectsModule, MasterdataModule, InventoryModule, PurchasingModule, SalesModule, OpeningModule, LedgerModule, AccountModule, DeliveryModule, ToolsModule, ReportsModule, ReferencesModule, SettingsModule, ImportModule],
  controllers: [HealthController],
})
export class AppModule {}
