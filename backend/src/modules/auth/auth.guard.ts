import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { levelOf, type PermissionLevel } from '@foodland/shared';
import { ADMIN_ROLE } from '@foodland/shared';
import type { FastifyRequest } from 'fastify';
import { clientInfoOf } from '@/common/client-info';
import { IS_PUBLIC, PERMISSION, type Actor, type PermissionMeta } from '@/common/auth-context';
import { forbidden, unauthorized } from '@/common/errors';
import { AuthService, SESSION_COOKIE } from './auth.service';

const RANK: Record<PermissionLevel, number> = { none: 0, view: 1, full: 2 };

export const metaOf = (request: FastifyRequest) => {
  const { browser, os } = clientInfoOf(String(request.headers['user-agent'] ?? ''));
  return { ip: request.ip, computer: String(request.headers['x-computer-name'] ?? browser).slice(0, 100), os };
};

/** Bảo vệ mọi đường dẫn trừ @Public: phải đăng nhập, rồi kiểm tra quyền theo @Permission. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<FastifyRequest & { actor?: Actor }>();
    const token = request.cookies?.[SESSION_COOKIE];
    if (!token) throw unauthorized();
    const actor = await this.auth.authenticate(token, metaOf(request));
    request.actor = actor;

    const meta = this.reflector.getAllAndOverride<PermissionMeta | undefined>(PERMISSION, targets);
    if (!meta) return true;
    if (meta.fn === 'admin') {
      if (actor.role.code !== ADMIN_ROLE) throw forbidden('Chỉ quản trị viên được thực hiện thao tác này.');
      return true;
    }
    const needed: 'view' | 'full' = meta.level ?? (request.method === 'GET' || request.method === 'HEAD' ? 'view' : 'full');
    const fns = Array.isArray(meta.fn) ? meta.fn : [meta.fn];
    if (!fns.some((fn) => RANK[levelOf(actor.role, fn)] >= RANK[needed])) throw forbidden();
    return true;
  }
}
