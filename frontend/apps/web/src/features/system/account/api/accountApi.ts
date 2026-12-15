import type { ActivityEntry, LoginDevice, LoginField, LogPage, LogQuery, PasswordChangeInput, ProfileInput, UserProfile } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

const logQuery = ({ search, from, to, page, pageSize }: LogQuery) => query({ search, from: from ?? undefined, to: to ?? undefined, page, pageSize });

export const accountApi = {
  get: () => http.get<UserProfile>('/account/profile'),
  save: (input: ProfileInput) => http.put('/account/profile', input),
  saveAvatar: (avatar: string) => http.put('/account/avatar', { avatar }),
  changeLogin: (field: LoginField, value: string) => http.put('/account/login', { field, value }),
  changePassword: (input: PasswordChangeInput) => http.put('/account/password', input),
  devices: (q: LogQuery) => http.get<LogPage<LoginDevice>>(`/account/devices${logQuery(q)}`),
  logoutDevices: (ids: string[]) => http.post('/account/devices/logout', { ids }),
  activities: (q: LogQuery) => http.get<LogPage<ActivityEntry>>(`/account/activities${logQuery(q)}`),
};
