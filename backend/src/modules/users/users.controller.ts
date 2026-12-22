import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import type { AppUserInput } from '@foodland/shared';
import { CurrentActor, Permission, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { TwoFactorService } from '../auth/two-factor.service';
import { UsersService } from './users.service';

const userSchema = z.object({
  userCode: z.string().trim().min(1, 'Mã người dùng không được để trống.').max(50),
  lastName: z.string().trim().max(150),
  firstName: z.string().trim().min(1, 'Nhập tên.').max(100),
  email: z.string().trim().email('Email không hợp lệ.').max(255),
  phone: z.string().trim().max(50).default(''),
  jobTitle: z.string().trim().max(100).default(''),
  roleCode: z.string().min(1, 'Chọn vai trò.'),
  employeeId: z.string().regex(/^\d+$/).nullable().default(null),
  status: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  password: z.string().max(200).optional(),
});

/** Không xóa người dùng (còn nhật ký, chứng từ); nghỉ việc thì chuyển "Ngừng". Chỉ Quản trị. */
@Controller('users')
@Permission('admin')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  @HttpCode(204)
  async create(@Body(new ZodPipe(userSchema)) body: AppUserInput, @CurrentActor() actor: Actor) {
    await this.users.create(body, actor);
  }

  /** Người mất điện thoại và mất luôn mã khôi phục: xóa 2 yếu tố, họ đăng nhập bằng mật khẩu rồi bật lại. */
  @Post(':id/two-factor/reset')
  @HttpCode(204)
  async resetTwoFactor(@Param('id') id: string, @CurrentActor() actor: Actor) {
    await this.twoFactor.reset(id, actor);
  }

  @Put(':id')
  @HttpCode(204)
  async update(@Param('id') id: string, @Body(new ZodPipe(userSchema)) body: AppUserInput, @CurrentActor() actor: Actor) {
    await this.users.update(id, body, actor);
  }
}
