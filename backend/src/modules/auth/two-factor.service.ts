import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import argon2 from 'argon2';
import { ACTIVITY_LABELS } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { badRequest, notFound, unauthorized } from '@/common/errors';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';
import { MailService } from './mail.service';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_SENDS = 5;
const RESEND_SECONDS = 60;
const MAX_CHALLENGES_PER_HOUR = 10;
export const TRUST_DAYS = 30;

type Purpose = 'login' | 'enable';
export interface Challenge {
  challenge: string;
  /** Email đã che bớt để hiện cho người dùng, vd `a***@gmail.com`. */
  email: string;
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const tooMany = (message: string) => new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);

export function maskEmail(email: string) {
  const [name = '', domain = ''] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

/**
 * Xác thực 2 yếu tố bằng mã 6 số gửi về email. Tùy chọn cho từng người; máy đã nhập mã đúng có thể được "nhớ" 30 ngày.
 * Mã chỉ lưu dạng băm, hết hạn sau 10 phút, nhập sai quá 5 lần thì hủy (phải đăng nhập lại từ đầu).
 */
@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger('TwoFactor');

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  private hashOf = (challengeId: string, code: string) => sha256(`${challengeId}:${code}`);

  private async user(userId: string) {
    const row = await this.db.selectFrom('appUser').selectAll().where('userId', '=', userId).executeTakeFirst();
    if (!row) throw notFound('Không tìm thấy người dùng.');
    return row;
  }

  private async deliver(email: string, code: string) {
    await this.mail.send(email, `Mã xác thực Foodland: ${code}`, `Mã xác thực của bạn là ${code}.\nMã có hiệu lực ${CODE_MINUTES} phút, chỉ dùng một lần.\n\nNếu bạn không vừa đăng nhập hoặc yêu cầu mã này, hãy đổi mật khẩu và báo quản trị viên.`);
  }

  /** Tạo lần chờ nhập mã và gửi mã về email. */
  async issue(userId: string, purpose: Purpose, remember = false): Promise<Challenge> {
    const u = await this.user(userId);
    const recent = await this.db
      .selectFrom('loginChallenge')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('userId', '=', userId)
      .where('createdAt', '>', new Date(Date.now() - 3_600_000))
      .executeTakeFirstOrThrow();
    if (Number(recent.n) >= MAX_CHALLENGES_PER_HOUR) throw tooMany('Đã gửi quá nhiều mã trong 1 giờ qua, hãy thử lại sau.');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const row = await this.db
      .insertInto('loginChallenge')
      .values({ userId, purpose, codeHash: 'pending', remember, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) })
      .returning('challengeId')
      .executeTakeFirstOrThrow();
    await this.db.updateTable('loginChallenge').set({ codeHash: this.hashOf(row.challengeId, code) }).where('challengeId', '=', row.challengeId).execute();
    try {
      await this.deliver(u.email, code);
    } catch (error) {
      await this.db.deleteFrom('loginChallenge').where('challengeId', '=', row.challengeId).execute();
      if (error instanceof HttpException) throw error;
      this.logger.error(`Không gửi được email mã xác thực: ${error instanceof Error ? error.message : String(error)}`);
      throw new HttpException('Không gửi được email mã xác thực. Hãy thử lại sau hoặc báo quản trị viên.', HttpStatus.SERVICE_UNAVAILABLE);
    }
    return { challenge: row.challengeId, email: maskEmail(u.email) };
  }

  /** Gửi lại mã mới cho cùng lần chờ: cách nhau 60 giây, tối đa 5 lần. */
  async resend(challengeId: string): Promise<Challenge> {
    const c = await this.db.selectFrom('loginChallenge').selectAll().where('challengeId', '=', challengeId).where('usedAt', 'is', null).where('expiresAt', '>', new Date()).executeTakeFirst();
    if (!c) throw unauthorized('Phiên nhập mã đã hết hạn. Hãy đăng nhập lại.');
    if (Date.now() - c.sentAt.getTime() < RESEND_SECONDS * 1000) throw tooMany(`Vui lòng đợi ${RESEND_SECONDS} giây rồi bấm gửi lại.`);
    if (c.sends >= MAX_SENDS) throw tooMany('Đã gửi lại quá nhiều lần. Hãy đăng nhập lại.');
    const u = await this.user(c.userId);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.db
      .updateTable('loginChallenge')
      .set((eb) => ({ codeHash: this.hashOf(challengeId, code), sentAt: new Date(), sends: eb('sends', '+', 1), attempts: 0, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) }))
      .where('challengeId', '=', challengeId)
      .execute();
    await this.deliver(u.email, code).catch(() => {
      throw new HttpException('Không gửi được email mã xác thực. Hãy thử lại sau.', HttpStatus.SERVICE_UNAVAILABLE);
    });
    return { challenge: challengeId, email: maskEmail(u.email) };
  }

  /**
   * Kiểm tra mã. Trả về người dùng khi đúng; `null` khi sai (đã tính một lần sai). Mỗi lần chờ chỉ dùng được một lần.
   * Tăng số lần nhập trong một câu lệnh có điều kiện nên nhiều yêu cầu cùng lúc cũng không vượt được giới hạn 5 lần.
   */
  async consume(challengeId: string, code: string, purpose: Purpose): Promise<{ userId: string; remember: boolean } | null> {
    if (!/^[0-9a-f-]{36}$/.test(challengeId)) throw unauthorized('Phiên nhập mã đã hết hạn. Hãy đăng nhập lại.');
    const c = await this.db
      .updateTable('loginChallenge')
      .set((eb) => ({ attempts: eb('attempts', '+', 1) }))
      .where('challengeId', '=', challengeId)
      .where('purpose', '=', purpose)
      .where('usedAt', 'is', null)
      .where('expiresAt', '>', new Date())
      .where('attempts', '<', MAX_ATTEMPTS)
      .returningAll()
      .executeTakeFirst();
    if (!c) throw unauthorized('Phiên nhập mã đã hết hạn hoặc nhập sai quá nhiều lần. Hãy đăng nhập lại.');
    const expected = Buffer.from(c.codeHash);
    const given = Buffer.from(this.hashOf(challengeId, code.replace(/\s/g, '')));
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const used = await this.db.updateTable('loginChallenge').set({ usedAt: new Date() }).where('challengeId', '=', challengeId).where('usedAt', 'is', null).returning('challengeId').executeTakeFirst();
    return used ? { userId: c.userId, remember: c.remember } : null;
  }

  // Máy được nhớ -------------------------------------------------------------------------------------------------

  async trust(userId: string, label: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.insertInto('trustedDevice').values({ userId, tokenHash: sha256(token), label: label || null, expiresAt: new Date(Date.now() + TRUST_DAYS * 86_400_000) }).execute();
    return token;
  }

  async isTrusted(userId: string, token: string | undefined): Promise<boolean> {
    if (!token) return false;
    const row = await this.db
      .updateTable('trustedDevice')
      .set({ lastUsedAt: new Date() })
      .where('userId', '=', userId)
      .where('tokenHash', '=', sha256(token))
      .where('expiresAt', '>', new Date())
      .returning('deviceId')
      .executeTakeFirst();
    return !!row;
  }

  async forgetDevices(userId: string, trx: Pick<Db, 'deleteFrom'> = this.db) {
    await trx.deleteFrom('trustedDevice').where('userId', '=', userId).execute();
  }

  // Bật, tắt ------------------------------------------------------------------------------------------------------

  /** Bước 1 khi bật: xác nhận mật khẩu rồi gửi mã thử về email, để chắc chắn email nhận được thư trước khi bật. */
  async requestEnable(password: string, actor: Actor): Promise<Challenge> {
    const u = await this.user(actor.user.id);
    if (!(await argon2.verify(u.passwordHash, password).catch(() => false))) throw badRequest('Mật khẩu không đúng.');
    if (u.twoFactorEnabledAt) throw badRequest('Tài khoản đã bật xác thực 2 yếu tố.');
    return this.issue(u.userId, 'enable');
  }

  async enable(challengeId: string, code: string, actor: Actor) {
    const found = await this.consume(challengeId, code, 'enable');
    if (!found || found.userId !== actor.user.id) throw badRequest('Mã không đúng. Kiểm tra email rồi nhập lại.');
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('appUser').set({ twoFactorEnabledAt: new Date() }).where('userId', '=', actor.user.id).execute();
      await this.audit.record(auditActorOf(actor), { object: 'Hệ thống', action: 'edit', detail: ACTIVITY_LABELS['two-factor-on'] }, trx);
    });
  }

  async disable(password: string, actor: Actor) {
    const u = await this.user(actor.user.id);
    if (!(await argon2.verify(u.passwordHash, password).catch(() => false))) throw badRequest('Mật khẩu không đúng.');
    if (!u.twoFactorEnabledAt) throw badRequest('Tài khoản chưa bật xác thực 2 yếu tố.');
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('appUser').set({ twoFactorEnabledAt: null }).where('userId', '=', u.userId).execute();
      await this.forgetDevices(u.userId, trx);
      await this.audit.record(auditActorOf(actor), { object: 'Hệ thống', action: 'edit', detail: ACTIVITY_LABELS['two-factor-off'] }, trx);
    });
  }

  /** Quản trị tắt giúp người không nhận được email nữa. */
  async reset(userId: string, actor: Actor) {
    const u = await this.user(userId);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('appUser').set({ twoFactorEnabledAt: null }).where('userId', '=', userId).execute();
      await this.forgetDevices(userId, trx);
      await this.audit.record(auditActorOf(actor), { object: 'Người dùng', action: 'edit', reference: `Mã người dùng: ${u.userCode}`, detail: 'Tắt xác thực 2 yếu tố.' }, trx);
    });
  }
}
