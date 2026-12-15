import { Module } from '@nestjs/common';
import { BankTransfersController, CashController, CashCountsController } from './cash.controller';
import { CashCountsService } from './cash-counts.service';
import { CashVouchersService } from './cash-vouchers.service';
import { DebtOffsetsController, DebtsController } from './debts.controller';
import { DebtsService } from './debts.service';
import { OffsetsService } from './offsets.service';

@Module({ controllers: [DebtsController, DebtOffsetsController, CashController, BankTransfersController, CashCountsController], providers: [DebtsService, OffsetsService, CashVouchersService, CashCountsService], exports: [DebtsService, OffsetsService, CashVouchersService] })
export class LedgerModule {}
