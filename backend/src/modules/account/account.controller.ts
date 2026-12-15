import { Body, Controller, Get, HttpCode, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import type { LogQuery } from '@foodland/shared';
import { CurrentActor, type Actor } from '@/common/auth-context';
import { ZodPipe } from '@/common/zod.pipe';
import { AccountService, avatarSchema, loginFieldSchema, logQuerySchema, passwordSchema, profileSchema, type ProfileBody } from './account.service';

/** "Tài khoản của tôi": ai đăng nhập cũng dùng được, chỉ đụng tới dữ liệu của chính mình. */
@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('profile') get(@CurrentActor() actor: Actor) { return this.account.get(actor); }
  @Put('profile') @HttpCode(204) async save(@Body(new ZodPipe(profileSchema)) b: ProfileBody, @CurrentActor() actor: Actor) { await this.account.save(b, actor); }
  @Put('avatar') @HttpCode(204) async avatar(@Body(new ZodPipe(avatarSchema)) b: { avatar: string }, @CurrentActor() actor: Actor) { await this.account.saveAvatar(b.avatar, actor); }
  @Put('login') @HttpCode(204) async login(@Body(new ZodPipe(loginFieldSchema)) b: { field: 'phone' | 'email'; value: string }, @CurrentActor() actor: Actor) { await this.account.changeLogin(b, actor); }
  @Put('password') @HttpCode(204) async password(@Body(new ZodPipe(passwordSchema)) b: { current: string; next: string; confirm: string }, @CurrentActor() actor: Actor) { await this.account.changePassword(b, actor); }
  @Get('devices') devices(@Query(new ZodPipe(logQuerySchema)) q: LogQuery, @CurrentActor() actor: Actor) { return this.account.devices(q, actor); }
  @Post('devices/logout') @HttpCode(204) async logoutDevices(@Body(new ZodPipe(z.object({ ids: z.array(z.string()) }))) b: { ids: string[] }, @CurrentActor() actor: Actor) { await this.account.logoutDevices(b.ids, actor); }
  @Get('activities') activities(@Query(new ZodPipe(logQuerySchema)) q: LogQuery, @CurrentActor() actor: Actor) { return this.account.activities(q, actor); }
}
