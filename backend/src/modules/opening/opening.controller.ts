import { Body, Controller, Delete, Get, HttpCode, Param, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { OpeningService, amountsSchema, bankRowSchema, partnerRowSchema, stockLineSchema, type BankRowInput, type PartnerRowInput, type StockLineInput } from './opening.service';

const kind = z.enum(['customer', 'vendor', 'employee']);
const entries = new ZodPipe(z.object({ kind, accountNo: z.string().min(1) }));
const bankEntries = new ZodPipe(z.object({ accountNo: z.string().default('1121') }));

/** Nhập số dư ban đầu (tài khoản, ngân hàng, công nợ, tồn kho đầu kỳ). Cần quyền "Số dư ban đầu". */
@Controller('opening')
@Permission('openingBalances')
export class OpeningController {
  constructor(private readonly opening: OpeningService) {}
  @Get('overview') overview() { return this.opening.overview(); }
  @Get('bank-entries') bankEntries(@Query(bankEntries) q: { accountNo: string }) { return this.opening.bankEntries(q.accountNo); }
  @Get('partner-entries') partnerEntries(@Query(entries) q: { kind: 'customer' | 'vendor' | 'employee'; accountNo: string }) { return this.opening.partnerEntries(q.kind, q.accountNo); }
  @Get('check') check() { return this.opening.check(); }
  @Get('stock-lines') stockLines() { return this.opening.stockLines(); }
  @Put('accounts/:accountNo') @HttpCode(204) async saveAccount(@Param('accountNo') accountNo: string, @Body(new ZodPipe(amountsSchema)) body: { debit: number; credit: number }, @CurrentActor() actor: Actor) { await this.opening.saveAccount(accountNo, body, actor); }
  @Put('banks') @HttpCode(204) async saveBanks(@Body(new ZodPipe(z.object({ rows: z.array(bankRowSchema) }))) body: { rows: BankRowInput[] }, @CurrentActor() actor: Actor) { await this.opening.saveBanks(body.rows, actor); }
  @Put('partners/:kind/:accountNo') @HttpCode(204) async savePartners(@Param('kind', new ZodPipe(kind)) k: 'customer' | 'vendor' | 'employee', @Param('accountNo') accountNo: string, @Body(new ZodPipe(z.object({ rows: z.array(partnerRowSchema) }))) body: { rows: PartnerRowInput[] }, @CurrentActor() actor: Actor) { await this.opening.savePartners(k, accountNo, body.rows, actor); }
  @Put('partner-detail/:kind/:accountNo') savePartnerDetail(@Param('kind', new ZodPipe(kind)) k: 'customer' | 'vendor' | 'employee', @Param('accountNo') accountNo: string, @Body(new ZodPipe(partnerRowSchema)) body: PartnerRowInput, @CurrentActor() actor: Actor) { return this.opening.savePartnerDetail(k, accountNo, body, actor); }
  @Put('stock-lines') @HttpCode(204) async saveStock(@Body(new ZodPipe(z.object({ lines: z.array(stockLineSchema), performerId: z.string() }))) body: { lines: StockLineInput[]; performerId: string }, @CurrentActor() actor: Actor) { await this.opening.saveStock(body.lines, body.performerId, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.opening.remove(id, actor); }
}
