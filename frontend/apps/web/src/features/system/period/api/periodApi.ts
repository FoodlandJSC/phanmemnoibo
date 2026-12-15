import type { PeriodSettings } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const periodApi = {
  get: () => http.get<PeriodSettings>('/settings/period'),
  setLock: (lockDate: string | null) => http.put<PeriodSettings>('/settings/period/lock', { lockDate }),
  setOpeningDate: (openingDate: string) => http.put<PeriodSettings>('/settings/period/opening-date', { openingDate }),
};
