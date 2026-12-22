import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { ToolSourceKind } from '@foodland/shared';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { allocationVoucherSchema, decreaseSchema, ToolVouchersService, toolStocktakeSchema, type AllocationVoucherBody, type DecreaseBody, type ToolStocktakeBody } from './tool-vouchers.service';
import { bulkSchema, isoDate, nextCodesSchema, toolSchema, ToolsService, type ToolBody } from './tools.service';

const range = z.object({ from: isoDate, to: isoDate });
const period = new ZodPipe(z.object({ month: z.coerce.number().int().min(1).max(12), year: z.coerce.number().int().min(2000).max(2200) }));

@Controller('tools')
@Permission('tools')
export class ToolsController {
  constructor(private readonly tools: ToolsService) {}
  @Get() list() { return this.tools.list(); }
  @Get('next-no') async nextNo() { return { no: await this.tools.nextNo() }; }
  @Get('source-lines') sourceLines(@Query(new ZodPipe(range.extend({ kind: z.enum(['otherIssue', 'directPurchase']) }))) q: { kind: ToolSourceKind; from: string; to: string }) { return this.tools.sourceLines(q.kind, q.from, q.to); }
  @Get('source-vouchers') sourceVouchers(@Query(new ZodPipe(range)) q: { from: string; to: string }) { return this.tools.sourceVouchers(q.from, q.to); }
  @Post('next-codes') @HttpCode(200) @Permission('tools', 'view') nextCodes(@Body(new ZodPipe(nextCodesSchema)) b: z.infer<typeof nextCodesSchema>) { return this.tools.nextCodes(b); }
  @Post('bulk') createMany(@Body(new ZodPipe(bulkSchema)) b: z.infer<typeof bulkSchema>, @CurrentActor() actor: Actor) { return this.tools.createMany(b.rows, actor); }
  @Get(':id') get(@Param('id') id: string) { return this.tools.get(id); }
  @Post() create(@Body(new ZodPipe(toolSchema)) b: ToolBody, @CurrentActor() actor: Actor) { return this.tools.create(b, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(toolSchema)) b: ToolBody, @CurrentActor() actor: Actor) { return this.tools.update(id, b, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.tools.remove(id, actor); }
}

@Controller('tool-allocations')
@Permission('tools')
export class ToolAllocationsController {
  constructor(private readonly vouchers: ToolVouchersService) {}
  @Get() list() { return this.vouchers.allocations(); }
  @Get('next-no') async nextNo() { return { no: await this.vouchers.allocationNextNo() }; }
  @Get('by-period') async byPeriod(@Query(period) q: { month: number; year: number }) { return { voucher: await this.vouchers.findByPeriod(q.month, q.year) }; }
  @Get('propose') propose(@Query(period) q: { month: number; year: number }) { return this.vouchers.propose(q.month, q.year); }
  @Get(':id') get(@Param('id') id: string) { return this.vouchers.allocation(id); }
  @Post() create(@Body(new ZodPipe(allocationVoucherSchema)) b: AllocationVoucherBody, @CurrentActor() actor: Actor) { return this.vouchers.saveAllocation(null, b, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(allocationVoucherSchema)) b: AllocationVoucherBody, @CurrentActor() actor: Actor) { return this.vouchers.saveAllocation(id, b, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.vouchers.removeAllocation(id, actor); }
}

@Controller('tool-decreases')
@Permission('tools')
export class ToolDecreasesController {
  constructor(private readonly vouchers: ToolVouchersService) {}
  @Get() list() { return this.vouchers.decreases(); }
  @Get('next-no') async nextNo() { return { no: await this.vouchers.decreaseNextNo() }; }
  @Get('candidates') candidates(@Query(new ZodPipe(z.object({ exceptId: z.string().optional() }))) q: { exceptId?: string }) { return this.vouchers.candidates(q.exceptId); }
  @Get(':id') get(@Param('id') id: string) { return this.vouchers.decrease(id); }
  @Post() create(@Body(new ZodPipe(decreaseSchema)) b: DecreaseBody, @CurrentActor() actor: Actor) { return this.vouchers.saveDecrease(null, b, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(decreaseSchema)) b: DecreaseBody, @CurrentActor() actor: Actor) { return this.vouchers.saveDecrease(id, b, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.vouchers.removeDecrease(id, actor); }
}

@Controller('tool-stocktakes')
@Permission('tools')
export class ToolStocktakesController {
  constructor(private readonly vouchers: ToolVouchersService) {}
  @Get() list() { return this.vouchers.stocktakes(); }
  @Get('next-no') async nextNo() { return { no: await this.vouchers.stocktakeNextNo() }; }
  @Get('propose') propose(@Query(new ZodPipe(z.object({ countDate: isoDate }))) q: { countDate: string }) { return this.vouchers.proposeStocktake(q.countDate); }
  @Get(':id') get(@Param('id') id: string) { return this.vouchers.stocktake(id); }
  @Post() create(@Body(new ZodPipe(toolStocktakeSchema)) b: ToolStocktakeBody, @CurrentActor() actor: Actor) { return this.vouchers.saveStocktake(null, b, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(toolStocktakeSchema)) b: ToolStocktakeBody, @CurrentActor() actor: Actor) { return this.vouchers.saveStocktake(id, b, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.vouchers.removeStocktake(id, actor); }
}
