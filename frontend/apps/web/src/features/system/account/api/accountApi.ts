import type {
  ActivityEntry,
  LoginChallenge,
  LoginDevice,
  LoginField,
  LogPage,
  LogQuery,
  PasswordChangeInput,
  ProfileInput,
  UserProfile,
} from '@foodland/shared';
import { http, query } from '@/shared/api/http';

const logQuery = ({ search, from, to, page, pageSize }: LogQuery) =>
  query({ search, from: from ?? undefined, to: to ?? undefined, page, pageSize });

export const accountApi = {
  get: () => http.get<UserProfile>('/account/profile'),
  save: (input: ProfileInput) => http.put('/account/profile', input),
  saveAvatar: (avatar: string) => http.put('/account/avatar', { avatar }),
  changeLogin: (field: LoginField, value: string) => http.put('/account/login', { field, value }),
  changePassword: (input: PasswordChangeInput) => http.put('/account/password', input),
  requestTwoFactor: (password: string) => http.post<LoginChallenge>('/account/two-factor/request', { password }),
  enableTwoFactor: (challenge: string, code: string) => http.post('/account/two-factor/enable', { challenge, code }),
  resendTwoFactor: (challenge: string) => http.post<LoginChallenge>('/account/two-factor/resend', { challenge }),
  disableTwoFactor: (password: string) => http.post('/account/two-factor/disable', { password }),
  devices: (q: LogQuery) => http.get<LogPage<LoginDevice>>(`/account/devices${logQuery(q)}`),
  logoutDevices: (ids: string[]) => http.post('/account/devices/logout', { ids }),
  activities: (q: LogQuery) =>
    http.get<LogPage<ActivityEntry>>(`/account/activities${logQuery(q)}`),
};
