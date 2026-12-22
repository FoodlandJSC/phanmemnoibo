import type { ClosingAccount, ClosingAccountInput } from '@foodland/shared';
import { accountListApi } from '@/shared/api/accountLists';

interface ClosingAccountsApi {
  list: () => Promise<ClosingAccount[]>;
  create: (input: ClosingAccountInput) => Promise<ClosingAccount>;
  update: (id: string, input: ClosingAccountInput) => Promise<ClosingAccount>;
  setActive: (id: string, isActive: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export const closingAccountsApi: ClosingAccountsApi = accountListApi<ClosingAccount, ClosingAccountInput>('closing-accounts');
