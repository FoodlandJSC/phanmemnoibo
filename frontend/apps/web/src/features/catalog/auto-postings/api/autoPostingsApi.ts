import type { AutoPosting, AutoPostingInput } from '@foodland/shared';
import { accountListApi } from '@/shared/api/accountLists';

interface AutoPostingsApi {
  list: () => Promise<AutoPosting[]>;
  create: (input: AutoPostingInput) => Promise<AutoPosting>;
  update: (id: string, input: AutoPostingInput) => Promise<AutoPosting>;
  remove: (id: string) => Promise<void>;
}

export const autoPostingsApi: AutoPostingsApi = accountListApi<AutoPosting, AutoPostingInput>('auto-postings');
