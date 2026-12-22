import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { CatalogService } from './catalog.service';

/**
 * Danh mục nhỏ lưu trong catalog_entry: /api/catalog/<slug> (xem catalog.kinds.ts).
 * Đọc: mọi người dùng đã đăng nhập (các trang khác dùng làm ô chọn). Ghi: cần "Toàn quyền" ở chức năng của danh mục,
 * kiểm tra trong service vì mỗi danh mục thuộc một chức năng khác nhau.
 */
@Controller('catalog/:slug')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@Param('slug') slug: string) {
    return this.catalog.list(slug);
  }

  @Post()
  create(@Param('slug') slug: string, @Body() body: unknown, @CurrentActor() actor: Actor) {
    return this.catalog.create(slug, body, actor);
  }

  @Put(':code')
  update(@Param('slug') slug: string, @Param('code') code: string, @Body() body: unknown, @CurrentActor() actor: Actor) {
    return this.catalog.update(slug, code, body, actor);
  }

  @Put(':code/active')
  @HttpCode(204)
  async setActive(
    @Param('slug') slug: string,
    @Param('code') code: string,
    @Body(new ZodPipe(z.object({ isActive: z.boolean() }))) body: { isActive: boolean },
    @CurrentActor() actor: Actor,
  ) {
    await this.catalog.setActive(slug, code, body.isActive, actor);
  }

  @Delete(':code')
  @HttpCode(204)
  async remove(@Param('slug') slug: string, @Param('code') code: string, @CurrentActor() actor: Actor) {
    await this.catalog.remove(slug, code, actor);
  }
}
