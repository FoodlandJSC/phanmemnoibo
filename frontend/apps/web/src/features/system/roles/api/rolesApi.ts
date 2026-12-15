import type { Role } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const rolesApi = {
  list: () => http.get<Role[]>('/roles'),
  create: (role: Omit<Role, 'code'>) => http.post<Role>('/roles', role),
  update: (code: string, role: Omit<Role, 'code'>) => http.put<Role>(`/roles/${encodeURIComponent(code)}`, role),
  remove: (code: string) => http.delete(`/roles/${encodeURIComponent(code)}`),
};
