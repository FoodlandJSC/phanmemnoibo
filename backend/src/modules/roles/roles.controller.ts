import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { FUNCTION_KEYS } from '@foodland/shared';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { RolesService, type RoleInput } from './roles.service';

const level = z.enum(['none', 'view', 'full']);
const roleSchema = z.object({
  name: z.string().trim().min(1, 'Tên vai trò không được để trống.').max(100),
  levels: z.record(z.string(), level).superRefine((levels, ctx) => {
    for (const key of Object.keys(levels)) {
      if (!(FUNCTION_KEYS as string[]).includes(key)) ctx.addIssue({ code: 'custom', message: `Chức năng không có: ${key}` });
    }
  }),
  viewPersonal: z.boolean(),
  canPost: z.boolean(),
});

@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** Mọi người dùng đã đăng nhập đọc được (để hiện tên vai trò); sửa thì chỉ Quản trị. */
  @Get()
  list() {
    return this.roles.list();
  }

  @Post()
  @Permission('admin')
  create(@Body(new ZodPipe(roleSchema)) body: RoleInput, @CurrentActor() actor: Actor) {
    return this.roles.create(body, actor);
  }

  @Put(':code')
  @HttpCode(204)
  @Permission('admin')
  async update(@Param('code') code: string, @Body(new ZodPipe(roleSchema)) body: RoleInput, @CurrentActor() actor: Actor) {
    await this.roles.update(code, body, actor);
  }

  @Delete(':code')
  @HttpCode(204)
  @Permission('admin')
  async remove(@Param('code') code: string, @CurrentActor() actor: Actor) {
    await this.roles.remove(code, actor);
  }
}
