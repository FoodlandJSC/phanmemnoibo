import { Global, Module } from '@nestjs/common';
import { AccountListsController } from './account-lists.controller';
import { AccountListsService } from './account-lists.service';
import { PeriodController } from './period.controller';
import { PeriodService } from './period.service';

@Global()
@Module({ controllers: [AccountListsController, PeriodController], providers: [AccountListsService, PeriodService], exports: [AccountListsService, PeriodService] })
export class SettingsModule {}
