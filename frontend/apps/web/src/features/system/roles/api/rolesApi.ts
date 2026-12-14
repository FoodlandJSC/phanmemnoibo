import type { Role } from '@foodland/shared';
import { rolesDb } from '@/mocks/rolesDb';
import { http, USE_BACKEND } from '@/shared/api/http';

const real: typeof rolesDb = {
  list: () => http.get<Role[]>('/roles'),
  create: (role: Omit<Role, 'code'>) => http.post<Role>('/roles', role),
  update: (code: string, role: Omit<Role, 'code'>) => http.put(`/roles/${encodeURIComponent(code)}`, role),
  remove: (code: string) => http.delete(`/roles/${encodeURIComponent(code)}`),
};

/** Chọn dữ liệu giả hay backend thật theo VITE_USE_BACKEND. */
export const rolesApi = USE_BACKEND ? real : rolesDb;
