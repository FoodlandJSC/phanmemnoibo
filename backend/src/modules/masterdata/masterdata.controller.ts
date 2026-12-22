import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { accountSchema, AccountsService, type AccountInput } from './accounts.service';
import { bankAccountSchema, BankAccountsService, type BankAccountInput } from './bank-accounts.service';
import { currencySchema, CurrenciesService, type CurrencyInput } from './currencies.service';
import { itemSchema, ItemsService, type ItemInput } from './items.service';
import { warehouseSchema, WarehousesService, type WarehouseInput } from './warehouses.service';

const active = new ZodPipe(z.object({ isActive: z.boolean() }));

/** Hệ thống tài khoản. Đọc: mọi người đã đăng nhập; ghi: Toàn quyền "Danh mục tài khoản và danh mục khác". id = số tài khoản. */
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}
  @Get() list() { return this.accounts.list(); }
  @Post() create(@Body(new ZodPipe(accountSchema)) body: AccountInput, @CurrentActor() actor: Actor) { return this.accounts.create(body, actor); }
  @Put(':code') update(@Param('code') code: string, @Body(new ZodPipe(accountSchema)) body: AccountInput, @CurrentActor() actor: Actor) { return this.accounts.update(code, body, actor); }
  @Put(':code/active') @HttpCode(204) async setActive(@Param('code') code: string, @Body(active) body: { isActive: boolean }, @CurrentActor() actor: Actor) { await this.accounts.setActive(code, body.isActive, actor); }
  @Delete(':code') @HttpCode(204) async remove(@Param('code') code: string, @CurrentActor() actor: Actor) { await this.accounts.remove(code, actor); }
}

/** Danh sách kho. Ghi cần Toàn quyền "Danh sách kho". */
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}
  @Get() list() { return this.warehouses.list(); }
  @Post() create(@Body(new ZodPipe(warehouseSchema)) body: WarehouseInput, @CurrentActor() actor: Actor) { return this.warehouses.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(warehouseSchema)) body: WarehouseInput, @CurrentActor() actor: Actor) { return this.warehouses.update(id, body, actor); }
  @Put(':id/active') @HttpCode(204) async setActive(@Param('id') id: string, @Body(active) body: { isActive: boolean }, @CurrentActor() actor: Actor) { await this.warehouses.setActive(id, body.isActive, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.warehouses.remove(id, actor); }
}

/** Vật tư hàng hóa. Ghi cần Toàn quyền "Vật tư hàng hóa". */
@Controller('items')
export class ItemsController {
  constructor(private readonly items: ItemsService) {}
  @Get() list() { return this.items.list(); }
  @Get('next-code') async nextCode() { return { code: await this.items.nextCode() }; }
  @Get(':id/image') image(@Param('id') id: string) { return this.items.image(id); }
  @Post() create(@Body(new ZodPipe(itemSchema)) body: ItemInput, @CurrentActor() actor: Actor) { return this.items.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(itemSchema)) body: ItemInput, @CurrentActor() actor: Actor) { return this.items.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.items.remove(id, actor); }
}

/** Tài khoản ngân hàng của công ty. Ghi cần Toàn quyền danh mục kế toán. */
@Controller('bank-accounts')
export class BankAccountsController {
  constructor(private readonly accounts: BankAccountsService) {}
  @Get() list() { return this.accounts.list(); }
  @Post() create(@Body(new ZodPipe(bankAccountSchema)) body: BankAccountInput, @CurrentActor() actor: Actor) { return this.accounts.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(bankAccountSchema)) body: BankAccountInput, @CurrentActor() actor: Actor) { return this.accounts.update(id, body, actor); }
  @Put(':id/active') @HttpCode(204) async setActive(@Param('id') id: string, @Body(active) body: { isActive: boolean }, @CurrentActor() actor: Actor) { await this.accounts.setActive(id, body.isActive, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.accounts.remove(id, actor); }
}

/** Loại tiền và tỷ giá. Ghi cần Toàn quyền danh mục kế toán. id = mã loại tiền. */
@Controller('currencies')
export class CurrenciesController {
  constructor(private readonly currencies: CurrenciesService) {}
  @Get() list() { return this.currencies.list(); }
  @Post() create(@Body(new ZodPipe(currencySchema)) body: CurrencyInput, @CurrentActor() actor: Actor) { return this.currencies.create(body, actor); }
  @Put(':code') update(@Param('code') code: string, @Body(new ZodPipe(currencySchema)) body: CurrencyInput, @CurrentActor() actor: Actor) { return this.currencies.update(code, body, actor); }
  @Put(':code/active') @HttpCode(204) async setActive(@Param('code') code: string, @Body(active) body: { isActive: boolean }, @CurrentActor() actor: Actor) { await this.currencies.setActive(code, body.isActive, actor); }
  @Delete(':code') @HttpCode(204) async remove(@Param('code') code: string, @CurrentActor() actor: Actor) { await this.currencies.remove(code, actor); }
}
