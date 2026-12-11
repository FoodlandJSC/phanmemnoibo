import type { Account, AccountInput } from '@foodland/shared';
import { accountsDb } from '@/mocks/accountsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const accountsApi = {
  list: (): Promise<Account[]> => accountsDb.list(),
  create: (input: AccountInput): Promise<Account> => accountsDb.create(input),
  update: (id: string, input: AccountInput): Promise<Account> => accountsDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => accountsDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => accountsDb.remove(id),
};
