import { Module } from '@nestjs/common';
import { AccountsService } from './accounts.service';
import { CurrenciesService } from './currencies.service';
import { BankAccountsService } from './bank-accounts.service';
import { ItemsService } from './items.service';
import { AccountsController, BankAccountsController, CurrenciesController, ItemsController, WarehousesController } from './masterdata.controller';
import { WarehousesService } from './warehouses.service';

@Module({ controllers: [AccountsController, WarehousesController, ItemsController, BankAccountsController, CurrenciesController], providers: [AccountsService, WarehousesService, ItemsService, BankAccountsService, CurrenciesService], exports: [AccountsService, WarehousesService, ItemsService, BankAccountsService, CurrenciesService] })
export class MasterdataModule {}
