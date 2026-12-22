import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { WithCreator, type CreatorSource } from '@/common/creator';
import { ownDocsOf } from '@/common/ownership';
import { ZodPipe } from '@/common/zod.pipe';
import { StockCountsService, stockCountSchema, type StockCountInput } from './stock-counts.service';
import { StockTransfersService, stockTransferSchema, type StockTransferInput } from './stock-transfers.service';
import { StockVouchersService, stockIssueSchema, stockReceiptSchema, type StockIssueInput, type StockReceiptInput } from './stock-vouchers.service';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Người lập theo nguồn của dòng trong danh sách Nhập/xuất kho (id là của chứng từ nguồn). */
const STOCK_SOURCES: Record<string, CreatorSource> = {
  receipt: { table: 'stock_receipt', idColumn: 'stock_receipt_id' },
  issue: { table: 'stock_issue', idColumn: 'stock_issue_id' },
  purchase: { table: 'purchase_voucher', idColumn: 'purchase_voucher_id' },
  sales: { table: 'sales_voucher', idColumn: 'sales_voucher_id' },
  purchaseReturn: { table: 'purchase_return', idColumn: 'purchase_return_id' },
  salesReturn: { table: 'sales_return', idColumn: 'sales_return_id' },
};
const range = new ZodPipe(z.object({ from: date, to: date }));

/** Nhập, xuất kho: danh sách mọi nguồn và phiếu nhập lập ở Kho. Cần quyền "Nhập, xuất kho". */
@Controller('stock-vouchers')
@Permission('stockVouchers')
export class StockVouchersController {
  constructor(private readonly vouchers: StockVouchersService) {}
  @Get() @WithCreator((row) => STOCK_SOURCES[String(row.source)] ?? null) list(@Query(range) q: { from: string; to: string }, @CurrentActor() actor: Actor) { return this.vouchers.list(q, ownDocsOf(actor)); }
  @Get('next-no') async nextNo() { return { no: await this.vouchers.nextReceiptNo() }; }
  @Get('returnable-issues') returnableIssues() { return this.vouchers.returnableIssues(); }
  @Get('by-reference') async byReference(@Query('note') note: string) { return (await this.vouchers.findByReference(note ?? '')) ?? null; }
  @Get(':id') get(@Param('id') id: string) { return this.vouchers.getReceipt(id); }
  @Post() create(@Body(new ZodPipe(stockReceiptSchema)) body: StockReceiptInput, @CurrentActor() actor: Actor) { return this.vouchers.createReceipt(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(stockReceiptSchema)) body: StockReceiptInput, @CurrentActor() actor: Actor) { return this.vouchers.updateReceipt(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.vouchers.removeReceipt(id, actor); }
}

/** Phiếu xuất kho khác. */
@Controller('stock-issues')
@Permission('stockVouchers')
export class StockIssuesController {
  constructor(private readonly vouchers: StockVouchersService) {}
  @Get('next-no') async nextNo() { return { no: await this.vouchers.nextIssueNo() }; }
  @Get(':id') get(@Param('id') id: string) { return this.vouchers.getIssue(id); }
  @Post() create(@Body(new ZodPipe(stockIssueSchema)) body: StockIssueInput, @CurrentActor() actor: Actor) { return this.vouchers.createIssue(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(stockIssueSchema)) body: StockIssueInput, @CurrentActor() actor: Actor) { return this.vouchers.updateIssue(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.vouchers.removeIssue(id, actor); }
}

/** Chuyển kho nội bộ. */
@Controller('stock-transfers')
@Permission('stockVouchers')
export class StockTransfersController {
  constructor(private readonly transfers: StockTransfersService) {}
  @Get() @WithCreator({ table: 'stock_issue', idColumn: 'stock_issue_id' }) list(@Query(range) q: { from: string; to: string }) { return this.transfers.list(q); }
  @Get('next-no') async nextNo() { return { no: await this.transfers.nextNo() }; }
  @Get(':id') get(@Param('id') id: string) { return this.transfers.get(id); }
  @Post() create(@Body(new ZodPipe(stockTransferSchema)) body: StockTransferInput, @CurrentActor() actor: Actor) { return this.transfers.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(stockTransferSchema)) body: StockTransferInput, @CurrentActor() actor: Actor) { return this.transfers.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.transfers.remove(id, actor); }
}

const balanceQuery = new ZodPipe(z.object({ toDate: date, warehouses: z.string().default('') }));

/** Kiểm kê vật tư, hàng hóa (biên bản kiểm kê). */
@Controller('stock-counts')
@Permission('stockCounts')
export class StockCountsController {
  constructor(private readonly counts: StockCountsService) {}
  @Get() @WithCreator({ table: 'stocktake', idColumn: 'stocktake_id' }) list() { return this.counts.list(); }
  @Get('next-no') async nextNo() { return { no: await this.counts.nextNo() }; }
  @Get('balances') balances(@Query(balanceQuery) q: { toDate: string; warehouses: string }) { return this.counts.balances(q.toDate, q.warehouses.split(',').filter(Boolean)); }
  @Post() create(@Body(new ZodPipe(stockCountSchema)) body: StockCountInput, @CurrentActor() actor: Actor) { return this.counts.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(stockCountSchema)) body: StockCountInput, @CurrentActor() actor: Actor) { return this.counts.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.counts.remove(id, actor); }
}
