import type { AccountObject, AccountObjectInput, AccountRole } from '@foodland/shared';
import { http } from '@/shared/api/http';

interface AccountObjectsApi {
  list: () => Promise<AccountObject[]>;
  create: (input: AccountObjectInput) => Promise<AccountObject>;
  update: (id: string, input: AccountObjectInput) => Promise<AccountObject>;
  remove: (id: string, role: AccountRole) => Promise<void>;
  nextCode: (role: AccountRole) => Promise<string>;
}

export const accountObjectsApi: AccountObjectsApi = {
      list: () => http.get<AccountObject[]>('/objects'),
      create: (input) => http.post<AccountObject>('/objects', input),
      update: (id, input) => http.put<AccountObject>(`/objects/${id}`, input),
      remove: (id, role) => http.delete(`/objects/${id}?role=${role}`),
      nextCode: async (role) => (await http.get<{ code: string }>(`/objects/next-code?role=${role}`)).code,
    };
