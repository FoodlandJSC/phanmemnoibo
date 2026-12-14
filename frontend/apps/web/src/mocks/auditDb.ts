import type { AuditEntry, AuditQuery } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { auditStore } from './auditStore';
import { clone, delay } from './delay';
import { requireAdmin } from './userStore';

const dayOf = (entry: AuditEntry) => dayjs(entry.at).format('YYYY-MM-DD');

export const auditDb = {
  async list({ from, to }: AuditQuery): Promise<AuditEntry[]> {
    await delay();
    requireAdmin();
    return clone(auditStore.entries.filter((e) => dayOf(e) >= from && dayOf(e) <= to).sort((a, b) => b.at.localeCompare(a.at)));
  },
};
