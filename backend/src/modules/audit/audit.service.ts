import { Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { AuditAction, AuditEntry, AuditQuery } from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import type { DB } from '@/db/schema';

export interface AuditActor {
  userId: string | null;
  userName: string;
  ip: string;
  computer: string;
}

/** Cột "Máy tính" của nhật ký: "Chrome · macOS". */
export const auditComputerOf = ({ computer, os }: { computer: string; os: string }) => [computer, os].filter(Boolean).join(' · ');
export const auditActorOf = (actor: Actor): AuditActor => ({ userId: actor.user.id, userName: actor.user.fullName, ip: actor.ip, computer: auditComputerOf(actor) });

export interface AuditInput {
  object: string;
  action: AuditAction;
  /** Mỗi tham chiếu một dòng, ví dụ "Số chứng từ: BH00001". */
  reference?: string;
  /** Nội dung thay đổi, nhiều dòng. Không ghi mật khẩu. */
  detail?: string;
}

@Injectable()
export class AuditService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Ghi nhật ký. Truyền `trx` để ghi trong cùng giao dịch với thao tác (cùng thành công hoặc cùng hủy). */
  async record(actor: AuditActor, entry: AuditInput, trx?: Transaction<DB>): Promise<void> {
    await (trx ?? this.db)
      .insertInto('auditLog')
      .values({
        userId: actor.userId,
        userName: actor.userName,
        object: entry.object,
        action: entry.action,
        reference: entry.reference ?? null,
        detail: entry.detail ?? null,
        computer: actor.computer || null,
        ip: actor.ip || null,
      })
      .execute();
  }

  /** Số lần đăng nhập sai gần đây theo email (chặn dò mật khẩu). */
  async recentFailedLogins(email: string, minutes: number): Promise<number> {
    const row = await this.db
      .selectFrom('auditLog')
      .select((eb) => eb.fn.countAll<string>().as('n'))
      .where('action', '=', 'login-failed')
      .where('reference', '=', `Email: ${email}`)
      .where('occurredAt', '>', new Date(Date.now() - minutes * 60_000))
      .executeTakeFirstOrThrow();
    return Number(row.n);
  }

  /** Các lần thao tác trên một chứng từ (cùng đối tượng, cùng tham chiếu), mới nhất trước. */
  async forReference(object: string, reference: string): Promise<AuditEntry[]> {
    const rows = await this.db
      .selectFrom('auditLog')
      .selectAll()
      .where('object', '=', object)
      .where('reference', '=', reference)
      .orderBy('occurredAt', 'desc')
      .limit(200)
      .execute();
    return rows.map(toEntry);
  }

  /** Nhật ký trong khoảng ngày (theo giờ máy chủ), mới nhất trước. */
  async list({ from, to }: AuditQuery, limit = 5000): Promise<AuditEntry[]> {
    const rows = await this.db
      .selectFrom('auditLog')
      .selectAll()
      .where('occurredAt', '>=', new Date(`${from}T00:00:00`))
      .where('occurredAt', '<', new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000))
      .orderBy('occurredAt', 'desc')
      .limit(limit)
      .execute();
    return rows.map(toEntry);
  }
}

const toEntry = (r: { auditId: string | number; userName: string; occurredAt: Date; object: string; action: string; reference: string | null; detail: string | null; computer: string | null; ip: string | null }): AuditEntry => ({
  id: r.auditId as AuditEntry['id'],
  userName: r.userName,
  at: r.occurredAt.toISOString(),
  object: r.object,
  action: r.action as AuditAction,
  reference: r.reference ?? '',
  detail: r.detail ?? '',
  computer: r.computer ?? '',
  ip: r.ip ?? '',
});
