import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { WithCreator } from '@/common/creator';
import { z } from 'zod';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ownDocsOf } from '@/common/ownership';
import { ZodPipe } from '@/common/zod.pipe';
import { QuotationsService, quotationSchema, type QuotationInput } from './quotations.service';

const range = new ZodPipe(z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Từ ngày không đúng định dạng.'), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Đến ngày không đúng định dạng.') }));

/** Báo giá. Xem cần quyền "Báo giá" mức Xem; thêm, sửa, xóa cần Toàn quyền. */
@Controller('quotations')
@Permission('quotations')
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}
  @WithCreator({ table: 'quotation', idColumn: 'quotation_id' }) @Get() list(@Query(range) query: { from: string; to: string }, @CurrentActor() actor: Actor) { return this.quotations.list(query, ownDocsOf(actor)); }
  @Get('next-no') async nextNo() { return { quoteNo: await this.quotations.nextNo() }; }
  @WithCreator({ table: 'quotation', idColumn: 'quotation_id' }) @Get(':id') get(@Param('id') id: string, @CurrentActor() actor: Actor) { return this.quotations.get(id, ownDocsOf(actor)); }
  @Post() create(@Body(new ZodPipe(quotationSchema)) body: QuotationInput, @CurrentActor() actor: Actor) { return this.quotations.create(body, actor); }
  @Put(':id') update(@Param('id') id: string, @Body(new ZodPipe(quotationSchema)) body: QuotationInput, @CurrentActor() actor: Actor) { return this.quotations.update(id, body, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('id') id: string, @CurrentActor() actor: Actor) { await this.quotations.remove(id, actor); }
}
