import { Injectable } from '@nestjs/common';
import type { PeriodSettings } from '@foodland/shared';
import { forbidden, badRequest } from '@/common/errors';
import { lockDateOf, openingDateOf } from '@/common/period';
import { todayIso } from '@/common/today';
import type { Actor } from '@/common/auth-context';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { auditActorOf, AuditService } from '../audit/audit.service';

const fmt = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'chưa khóa');

/**
 * Kỳ kế toán: ngày khóa sổ và ngày của số dư đầu kỳ. Việc chặn sửa chứng từ đã khóa nằm ở CSDL
 * (migration 0024), nên chỉ cần ghi `lock_date` là mọi đường ghi đều bị chặn.
 */
@Injectable()
export class PeriodService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<PeriodSettings> {
    return { openingDate: await openingDateOf(this.db), lockDate: await lockDateOf(this.db) };
  }

  private async save(key: string, value: string | null, actor: Actor, label: string, before: string | null) {
    await this.db.transaction().execute(async (trx) => {
      await trx
        .insertInto('appSetting')
        .values({ settingKey: key, settingValue: JSON.stringify(value ?? '') })
        .onConflict((oc) => oc.column('settingKey').doUpdateSet({ settingValue: JSON.stringify(value ?? ''), updatedAt: new Date() }))
        .execute();
      await this.audit.record(auditActorOf(actor), { object: 'Khóa sổ', action: 'edit', reference: label, detail: `- ${label}: ${fmt(before)} → ${fmt(value)}` }, trx);
    });
  }

  /** Khóa sổ đến hết `date`; `null` = mở khóa. Không khóa tới ngày chưa tới (sẽ chặn luôn công việc hôm nay). */
  async setLock(date: string | null, actor: Actor): Promise<PeriodSettings> {
    if (date !== null && date > todayIso()) throw badRequest('Không khóa sổ tới ngày chưa tới.');
    const current = await this.get();
    if (date === current.lockDate) return current;
    await this.save('lock_date', date, actor, 'Ngày khóa sổ', current.lockDate);
    return this.get();
  }

  /** Đổi ngày số dư đầu kỳ: chỉ khi chưa khóa sổ, vì khóa rồi thì số dư đầu kỳ không đổi nữa. */
  async setOpeningDate(date: string, actor: Actor): Promise<PeriodSettings> {
    const current = await this.get();
    if (current.lockDate) throw forbidden('Đã khóa sổ, không đổi được ngày số dư đầu kỳ. Mở khóa sổ trước.');
    if (date === current.openingDate) return current;
    await this.save('opening_date', date, actor, 'Ngày số dư đầu kỳ', current.openingDate);
    return this.get();
  }
}
