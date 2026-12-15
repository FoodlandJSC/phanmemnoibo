import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { jwtVerify, SignJWT } from 'jose';
import type { LoginInput, Session } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { unauthorized } from '@/common/errors';
import { loadEnv } from '@/config/env';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, auditComputerOf, AuditService, type AuditActor } from '../audit/audit.service';
import { toRole } from '../roles/role.mapper';

export const SESSION_COOKIE = 'foodland_session';
const MAX_FAILED = 10;
const FAILED_WINDOW_MINUTES = 15;

export interface RequestMeta {
  ip: string;
  computer: string;
  os: string;
}

@Injectable()
export class AuthService {
  private readonly key = new TextEncoder().encode(loadEnv().JWT_SECRET);

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /** Kiểm tra email, mật khẩu; trả mã phiên và thời hạn (giây). Sai thì ghi nhật ký "Đăng nhập sai". */
  async login({ email, password, remember }: LoginInput, meta: RequestMeta): Promise<{ token: string; maxAgeSeconds: number; remember: boolean }> {
    const normalized = email.trim().toLowerCase();
    const trail = (userId: string | null, userName: string): AuditActor => ({ userId, userName, ip: meta.ip, computer: auditComputerOf(meta) });
    if ((await this.audit.recentFailedLogins(normalized, FAILED_WINDOW_MINUTES)) >= MAX_FAILED) {
      throw new HttpException(`Đăng nhập sai quá nhiều lần, thử lại sau ${FAILED_WINDOW_MINUTES} phút.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    const user = await this.db.selectFrom('appUser').selectAll().where((eb) => eb(eb.fn('lower', ['email']), '=', normalized)).executeTakeFirst();
    const valid = user ? await argon2.verify(user.passwordHash, password).catch(() => false) : false;
    if (!user || !valid) {
      await this.audit.record(trail(user?.userId ?? null, user?.fullName ?? normalized), { object: 'Hệ thống', action: 'login-failed', reference: `Email: ${normalized}` });
      throw unauthorized('Email hoặc mật khẩu không đúng.');
    }
    if (user.status !== 1) throw unauthorized('Tài khoản đã ngừng hoặc chưa kích hoạt. Hãy liên hệ quản trị viên.');

    const env = loadEnv();
    const hours = remember ? env.SESSION_REMEMBER_HOURS : env.SESSION_HOURS;
    const session = await this.db.insertInto('userSession')
      .values({ userId: user.userId, computer: meta.computer || null, os: meta.os || null, ip: meta.ip || null, expiresAt: new Date(Date.now() + hours * 3_600_000) })
      .returning('sessionId').executeTakeFirstOrThrow();
    const token = await new SignJWT({ sid: session.sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(user.userId).setIssuedAt().setExpirationTime(`${Math.round(hours * 3600)}s`).sign(this.key);
    await this.db.updateTable('appUser').set({ lastLoginAt: new Date() }).where('userId', '=', user.userId).execute();
    await this.audit.record(trail(user.userId, user.fullName), { object: 'Hệ thống', action: 'login' });
    return { token, maxAgeSeconds: Math.round(hours * 3600), remember };
  }

  /** Giải mã phiên và nạp người dùng, vai trò hiện tại. Người dùng bị ngừng giữa chừng thì phiên mất hiệu lực ngay. */
  async authenticate(token: string, meta: RequestMeta): Promise<Actor> {
    let userId: string;
    let sessionId: string;
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
      userId = String(payload.sub);
      sessionId = String(payload.sid ?? '');
      if (!/^[0-9a-f-]{36}$/.test(sessionId)) throw new Error('missing session');
    } catch {
      throw unauthorized();
    }
    const row = await this.db
      .selectFrom('appUser')
      .innerJoin('role', 'role.roleCode', 'appUser.roleCode')
      .innerJoin('userSession', 'userSession.userId', 'appUser.userId')
      .select(['appUser.userId', 'appUser.userCode', 'appUser.email', 'appUser.fullName', 'appUser.status', 'role.roleCode', 'role.roleName', 'role.permissions', 'role.canViewHr', 'role.canPost'])
      .where('appUser.userId', '=', userId)
      .where('userSession.sessionId', '=', sessionId)
      .where('userSession.revokedAt', 'is', null)
      .executeTakeFirst();
    if (!row || row.status !== 1) throw unauthorized();
    return {
      user: { id: row.userId, userCode: row.userCode, email: row.email, fullName: row.fullName, roleCode: row.roleCode },
      role: toRole(row),
      sessionId,
      ...meta,
    };
  }

  sessionOf(actor: Actor): Session {
    return { userId: actor.user.id, role: actor.role };
  }

  async logout(actor: Actor) {
    await this.db.updateTable('userSession').set({ revokedAt: new Date() }).where('sessionId', '=', actor.sessionId).execute();
    await this.audit.record(auditActorOf(actor), { object: 'Hệ thống', action: 'logout' });
  }
}
