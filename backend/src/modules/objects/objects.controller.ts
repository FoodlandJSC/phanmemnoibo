import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { objectSchema, type ObjectInput } from './objects.mapper';
import { ObjectsService, type ObjectRole } from './objects.service';

const roleQuery = new ZodPipe(z.enum(['customer', 'vendor', 'employee'], { error: 'Vai trò không hợp lệ.' }));

/** Đối tượng: khách hàng, nhà cung cấp, nhân viên (một bảng account_object). Ghi cần Toàn quyền ở chức năng của từng vai trò. */
@Controller('objects')
export class ObjectsController {
  constructor(private readonly objects: ObjectsService) {}

  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.objects.list(actor);
  }

  @Get('partners')
  partners() {
    return this.objects.listPartners();
  }

  @Get('next-code')
  nextCode(@Query('role', roleQuery) role: ObjectRole) {
    return this.objects.nextCode(role).then((code) => ({ code }));
  }

  @Post()
  create(@Body(new ZodPipe(objectSchema)) body: ObjectInput, @CurrentActor() actor: Actor) {
    return this.objects.create(body, actor);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body(new ZodPipe(objectSchema)) body: ObjectInput, @CurrentActor() actor: Actor) {
    return this.objects.update(id, body, actor);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string, @Query('role', roleQuery) role: ObjectRole, @CurrentActor() actor: Actor) {
    await this.objects.remove(id, role, actor);
  }
}
