import type { DefaultAccount, DefaultAccountInput } from '@foodland/shared';
import { accountListApi } from '@/shared/api/accountLists';

interface DefaultAccountsApi {
  list: () => Promise<DefaultAccount[]>;
  create: (input: DefaultAccountInput) => Promise<DefaultAccount>;
  update: (id: string, input: DefaultAccountInput) => Promise<DefaultAccount>;
  remove: (id: string) => Promise<void>;
}

export const defaultAccountsApi: DefaultAccountsApi = accountListApi<DefaultAccount, DefaultAccountInput>('default-accounts');
