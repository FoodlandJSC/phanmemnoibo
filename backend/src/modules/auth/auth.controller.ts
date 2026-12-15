import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { LoginInput } from '@foodland/shared';
import { CurrentActor, Public, type Actor } from '@/common/auth-context';
import { loadEnv } from '@/config/env';
import { ZodPipe } from '@/common/zod.pipe';
import { metaOf } from './auth.guard';
import { AuthService, SESSION_COOKIE } from './auth.service';

const loginSchema = z.object({
  email: z.string().min(1, 'Nhập email.'),
  password: z.string().min(1, 'Nhập mật khẩu.'),
  remember: z.boolean().default(false),
});

const cookieOptions = () => {
  const env = loadEnv();
  const secure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production';
  return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
};

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(204)
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const { token, maxAgeSeconds, remember } = await this.auth.login(body, metaOf(request));
    // Không chọn "Ghi nhớ" thì cookie phiên: đóng trình duyệt là mất.
    reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions(), ...(remember ? { maxAge: maxAgeSeconds } : {}) });
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentActor() actor: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    await this.auth.logout(actor);
    reply.clearCookie(SESSION_COOKIE, cookieOptions());
  }

  /** 401 khi chưa đăng nhập: FE hiểu là "không có phiên". */
  @Get('session')
  session(@CurrentActor() actor: Actor) {
    return this.auth.sessionOf(actor);
  }
}
