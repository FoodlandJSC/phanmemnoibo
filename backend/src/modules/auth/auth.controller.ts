import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { LoginChallenge, LoginCodeInput, LoginInput } from '@foodland/shared';
import { CurrentActor, Public, type Actor } from '@/common/auth-context';
import { loadEnv } from '@/config/env';
import { ZodPipe } from '@/common/zod.pipe';
import { metaOf } from './auth.guard';
import { AuthService, SESSION_COOKIE } from './auth.service';
import { TRUST_DAYS, TwoFactorService } from './two-factor.service';

const loginSchema = z.object({
  email: z.string().min(1, 'Nhập email.'),
  password: z.string().min(1, 'Nhập mật khẩu.'),
  remember: z.boolean().default(false),
});
const codeSchema = z.object({
  challenge: z.string().min(1).max(60),
  code: z.string().trim().min(1, 'Nhập mã xác thực.').max(20),
  trustDevice: z.boolean().default(false),
});
const resendSchema = z.object({ challenge: z.string().min(1).max(60) });

/** Cookie ghi nhớ máy đã nhập mã 2 yếu tố đúng (30 ngày). */
export const DEVICE_COOKIE = 'foodland_device';

const cookieOptions = () => {
  const env = loadEnv();
  const secure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production';
  return { httpOnly: true, sameSite: 'lax' as const, secure, path: '/' };
};

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  /** 204 + cookie phiên khi vào được; 200 + `LoginChallenge` khi còn phải nhập mã gửi về email. */
  @Public()
  @Post('login')
  async login(@Body(new ZodPipe(loginSchema)) body: LoginInput, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const outcome = await this.auth.login(body, metaOf(request), request.cookies?.[DEVICE_COOKIE]);
    if (outcome.kind === 'challenge') {
      const challenge: LoginChallenge = { twoFactor: true, challenge: outcome.challenge, email: outcome.email };
      return reply.status(200).send(challenge);
    }
    // Không chọn "Ghi nhớ" thì cookie phiên: đóng trình duyệt là mất.
    reply.setCookie(SESSION_COOKIE, outcome.token, { ...cookieOptions(), ...(outcome.remember ? { maxAge: outcome.maxAgeSeconds } : {}) });
    return reply.status(204).send();
  }

  /** Nhập mã 6 số đã gửi về email sau khi nhập đúng mật khẩu. */
  @Public()
  @Post('login/verify')
  async verify(@Body(new ZodPipe(codeSchema)) body: LoginCodeInput, @Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const { token, maxAgeSeconds, remember, trustedToken } = await this.auth.verifyCode(body, metaOf(request));
    reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions(), ...(remember ? { maxAge: maxAgeSeconds } : {}) });
    if (trustedToken) reply.setCookie(DEVICE_COOKIE, trustedToken, { ...cookieOptions(), maxAge: TRUST_DAYS * 86_400 });
    return reply.status(204).send();
  }

  @Public()
  @Post('login/resend')
  resend(@Body(new ZodPipe(resendSchema)) body: { challenge: string }) {
    return this.twoFactor.resend(body.challenge);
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
