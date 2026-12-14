import type { CompanyBankAccount, CompanyBankAccountInput } from '@foodland/shared';
import { bankAccountsDb } from '@/mocks/bankAccountsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const bankAccountsApi = {
  list: (): Promise<CompanyBankAccount[]> => bankAccountsDb.list(),
  create: (input: CompanyBankAccountInput): Promise<CompanyBankAccount> => bankAccountsDb.create(input),
  update: (id: string, input: CompanyBankAccountInput): Promise<CompanyBankAccount> => bankAccountsDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => bankAccountsDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => bankAccountsDb.remove(id),
};
