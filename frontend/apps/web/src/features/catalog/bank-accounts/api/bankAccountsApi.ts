import type { CompanyBankAccount, CompanyBankAccountInput } from '@foodland/shared';
import { http } from '@/shared/api/http';

const path = (id: string) => `/bank-accounts/${id}`;

export const bankAccountsApi = {
  list: () => http.get<CompanyBankAccount[]>('/bank-accounts'),
  create: (input: CompanyBankAccountInput) => http.post<CompanyBankAccount>('/bank-accounts', input),
  update: (id: string, input: CompanyBankAccountInput) => http.put<CompanyBankAccount>(path(id), input),
  setActive: (id: string, isActive: boolean) => http.put(`${path(id)}/active`, { isActive }),
  remove: (id: string) => http.delete(path(id)),
};
