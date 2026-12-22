import type { AppUser, AppUserInput } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const usersApi = {
  list: () => http.get<AppUser[]>('/users'),
  create: (input: AppUserInput) => http.post<AppUser>('/users', input),
  resetTwoFactor: (id: string) => http.post(`/users/${encodeURIComponent(id)}/two-factor/reset`),
  update: (id: string, input: AppUserInput) =>
    http.put<AppUser>(`/users/${encodeURIComponent(id)}`, input),
};
