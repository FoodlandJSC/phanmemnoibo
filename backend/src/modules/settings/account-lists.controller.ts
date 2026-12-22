import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { AccountListsService } from './account-lists.service';

/** Tài khoản ngầm định, tài khoản kết chuyển, định khoản tự động: /api/account-lists/<slug>. Đọc: mọi người đã đăng nhập; ghi: Toàn quyền danh mục kế toán. */
@Controller('account-lists/:slug')
export class AccountListsController {
  constructor(private readonly lists: AccountListsService) {}
  @Get() list(@Param('slug') slug: string) { return this.lists.list(slug); }
  @Post() create(@Param('slug') slug: string, @Body() body: unknown, @CurrentActor() actor: Actor) { return this.lists.create(slug, body, actor); }
  @Put(':id') update(@Param('slug') slug: string, @Param('id') id: string, @Body() body: unknown, @CurrentActor() actor: Actor) { return this.lists.update(slug, id, body, actor); }
  @Put(':id/active') @HttpCode(204) async setActive(@Param('slug') slug: string, @Param('id') id: string, @Body(new ZodPipe(z.object({ isActive: z.boolean() }))) body: { isActive: boolean }, @CurrentActor() actor: Actor) { await this.lists.setActive(slug, id, body.isActive, actor); }
  @Delete(':id') @HttpCode(204) async remove(@Param('slug') slug: string, @Param('id') id: string, @CurrentActor() actor: Actor) { await this.lists.remove(slug, id, actor); }
}
