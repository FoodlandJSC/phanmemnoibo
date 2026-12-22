import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import { jwtVerify, SignJWT } from 'jose';
import type { LoginCodeInput, LoginInput, Session } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { unauthorized } from '@/common/errors';
import { loadEnv } from '@/config/env';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, auditComputerOf, AuditService, type AuditActor } from '../audit/audit.service';
import { toRole } from '../roles/role.mapper';
import { TwoFactorService, type Challenge } from './two-factor.service';

export const SESSION_COOKIE = 'foodland_session';
const MAX_FAILED = 10;
const FAILED_WINDOW_MINUTES = 15;

/** Đăng nhập xong (có phiên) hoặc đang chờ mã xác thực 2 yếu tố gửi về email. */
export type LoginOutcome = ({ kind: 'session'; token: string; maxAgeSeconds: number; remember: boolean }) | ({ kind: 'challenge' } & Challenge);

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
    private readonly twoFactor: TwoFactorService,
  ) {}

  private trailOf(meta: RequestMeta, userId: string | null, userName: string): AuditActor {
    return { userId, userName, ip: meta.ip, computer: auditComputerOf(meta) };
  }

  private async checkLocked(email: string) {
    if ((await this.audit.recentFailedLogins(email, FAILED_WINDOW_MINUTES)) >= MAX_FAILED) {
      throw new HttpException(`Đăng nhập sai quá nhiều lần, thử lại sau ${FAILED_WINDOW_MINUTES} phút.`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /**
   * Kiểm tra email, mật khẩu. Tài khoản bật 2 yếu tố và máy này chưa được nhớ thì chưa cấp phiên: gửi mã về email và trả
   * lần chờ nhập mã. Sai thì ghi nhật ký "Đăng nhập sai".
   */
  async login({ email, password, remember }: LoginInput, meta: RequestMeta, trustedToken?: string): Promise<LoginOutcome> {
    const normalized = email.trim().toLowerCase();
    await this.checkLocked(normalized);
    const user = await this.db.selectFrom('appUser').selectAll().where((eb) => eb(eb.fn('lower', ['email']), '=', normalized)).executeTakeFirst();
    const valid = user ? await argon2.verify(user.passwordHash, password).catch(() => false) : false;
    if (!user || !valid) {
      await this.audit.record(this.trailOf(meta, user?.userId ?? null, user?.fullName ?? normalized), { object: 'Hệ thống', action: 'login-failed', reference: `Email: ${normalized}` });
      throw unauthorized('Email hoặc mật khẩu không đúng.');
    }
    if (user.status !== 1) throw unauthorized('Tài khoản đã ngừng hoặc chưa kích hoạt. Hãy liên hệ quản trị viên.');
    if (user.twoFactorEnabledAt && !(await this.twoFactor.isTrusted(user.userId, trustedToken))) {
      const challenge = await this.twoFactor.issue(user.userId, 'login', remember);
      return { kind: 'challenge', ...challenge };
    }
    return { kind: 'session', ...(await this.startSession(user, remember, meta)) };
  }

  /** Bước nhập mã sau mật khẩu. Sai mã tính vào giới hạn đăng nhập sai như sai mật khẩu. */
  async verifyCode({ challenge, code, trustDevice }: LoginCodeInput, meta: RequestMeta): Promise<{ token: string; maxAgeSeconds: number; remember: boolean; trustedToken?: string }> {
    const found = await this.twoFactor.consume(challenge, code, 'login');
    const owner = found ? await this.db.selectFrom('appUser').selectAll().where('userId', '=', found.userId).executeTakeFirst() : undefined;
    if (!found || !owner) {
      const row = await this.db.selectFrom('loginChallenge').innerJoin('appUser', 'appUser.userId', 'loginChallenge.userId').select(['appUser.userId', 'appUser.fullName', 'appUser.email']).where('loginChallenge.challengeId', '=', challenge).executeTakeFirst();
      if (row) await this.audit.record(this.trailOf(meta, row.userId, row.fullName), { object: 'Hệ thống', action: 'login-failed', reference: `Email: ${row.email.toLowerCase()}`, detail: 'Sai mã xác thực 2 yếu tố.' });
      throw unauthorized('Mã không đúng. Kiểm tra email và nhập lại.');
    }
    await this.checkLocked(owner.email.toLowerCase());
    if (owner.status !== 1) throw unauthorized('Tài khoản đã ngừng hoặc chưa kích hoạt. Hãy liên hệ quản trị viên.');
    const session = await this.startSession(owner, found.remember, meta);
    return { ...session, ...(trustDevice ? { trustedToken: await this.twoFactor.trust(owner.userId, `${meta.computer} ${meta.os}`.trim()) } : {}) };
  }

  private async startSession(user: { userId: string; fullName: string }, remember: boolean, meta: RequestMeta) {
    const env = loadEnv();
    const hours = remember ? env.SESSION_REMEMBER_HOURS : env.SESSION_HOURS;
    const session = await this.db.insertInto('userSession')
      .values({ userId: user.userId, computer: meta.computer || null, os: meta.os || null, ip: meta.ip || null, expiresAt: new Date(Date.now() + hours * 3_600_000) })
      .returning('sessionId').executeTakeFirstOrThrow();
    const token = await new SignJWT({ sid: session.sessionId }).setProtectedHeader({ alg: 'HS256' }).setSubject(user.userId).setIssuedAt().setExpirationTime(`${Math.round(hours * 3600)}s`).sign(this.key);
    await this.db.updateTable('appUser').set({ lastLoginAt: new Date() }).where('userId', '=', user.userId).execute();
    await this.audit.record(this.trailOf(meta, user.userId, user.fullName), { object: 'Hệ thống', action: 'login' });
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
      .select(['appUser.userId', 'appUser.userCode', 'appUser.email', 'appUser.fullName', 'appUser.employeeId', 'appUser.status', 'role.roleCode', 'role.roleName', 'role.permissions', 'role.canViewHr', 'role.canPost'])
      .where('appUser.userId', '=', userId)
      .where('userSession.sessionId', '=', sessionId)
      .where('userSession.revokedAt', 'is', null)
      .executeTakeFirst();
    if (!row || row.status !== 1) throw unauthorized();
    return {
      user: { id: row.userId, userCode: row.userCode, email: row.email, fullName: row.fullName, roleCode: row.roleCode, employeeId: row.employeeId },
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
