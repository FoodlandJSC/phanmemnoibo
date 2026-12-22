import type { Account, AccountInput } from '@foodland/shared';
import { http } from '@/shared/api/http';

interface AccountsApi {
  list: () => Promise<Account[]>;
  create: (input: AccountInput) => Promise<Account>;
  update: (id: string, input: AccountInput) => Promise<Account>;
  setActive: (id: string, isActive: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const path = (id: string) => `/accounts/${encodeURIComponent(id)}`;

export const accountsApi: AccountsApi = {
      list: () => http.get<Account[]>('/accounts'),
      create: (input) => http.post<Account>('/accounts', input),
      update: (id, input) => http.put<Account>(path(id), input),
      setActive: (id, isActive) => http.put(`${path(id)}/active`, { isActive }),
      remove: (id) => http.delete(path(id)),
    };
