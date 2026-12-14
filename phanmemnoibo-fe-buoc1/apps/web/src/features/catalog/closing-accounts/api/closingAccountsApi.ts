import type { ClosingAccount, ClosingAccountInput } from '@foodland/shared';
import { closingAccountsDb } from '@/mocks/closingAccountsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const closingAccountsApi = {
  list: (): Promise<ClosingAccount[]> => closingAccountsDb.list(),
  create: (input: ClosingAccountInput): Promise<ClosingAccount> => closingAccountsDb.create(input),
  update: (id: string, input: ClosingAccountInput): Promise<ClosingAccount> => closingAccountsDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => closingAccountsDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => closingAccountsDb.remove(id),
};
