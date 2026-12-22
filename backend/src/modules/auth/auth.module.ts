import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { MailService } from './mail.service';
import { TwoFactorService } from './two-factor.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, TwoFactorService, MailService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [AuthService, TwoFactorService],
})
export class AuthModule {}
