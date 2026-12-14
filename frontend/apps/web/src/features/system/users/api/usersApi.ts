import type { AppUser, AppUserInput } from '@foodland/shared';
import { usersDb } from '@/mocks/usersDb';
import { http, USE_BACKEND } from '@/shared/api/http';

const real: typeof usersDb = {
  list: () => http.get<AppUser[]>('/users'),
  create: (input: AppUserInput) => http.post('/users', input),
  update: (id: string, input: AppUserInput) => http.put(`/users/${encodeURIComponent(id)}`, input),
};

/** Chọn dữ liệu giả hay backend thật theo VITE_USE_BACKEND. */
export const usersApi = USE_BACKEND ? real : usersDb;
