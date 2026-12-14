import type { DefaultAccount, DefaultAccountInput } from '@foodland/shared';
import { defaultAccountsDb } from '@/mocks/defaultAccountsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const defaultAccountsApi = {
  list: (): Promise<DefaultAccount[]> => defaultAccountsDb.list(),
  create: (input: DefaultAccountInput): Promise<DefaultAccount> => defaultAccountsDb.create(input),
  update: (id: string, input: DefaultAccountInput): Promise<DefaultAccount> => defaultAccountsDb.update(id, input),
  remove: (id: string): Promise<void> => defaultAccountsDb.remove(id),
};
