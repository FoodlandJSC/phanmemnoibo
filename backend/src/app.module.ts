import { Module } from '@nestjs/common';
import { DbModule } from './db/db.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { HealthController } from './modules/health.controller';
import { RolesModule } from './modules/roles/roles.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [DbModule, AuditModule, AuthModule, RolesModule, UsersModule, CatalogModule],
  controllers: [HealthController],
})
export class AppModule {}
