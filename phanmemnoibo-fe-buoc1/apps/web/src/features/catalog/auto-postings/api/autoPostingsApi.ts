import type { AutoPosting, AutoPostingInput } from '@foodland/shared';
import { autoPostingsDb } from '@/mocks/autoPostingsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const autoPostingsApi = {
  list: (): Promise<AutoPosting[]> => autoPostingsDb.list(),
  create: (input: AutoPostingInput): Promise<AutoPosting> => autoPostingsDb.create(input),
  update: (id: string, input: AutoPostingInput): Promise<AutoPosting> => autoPostingsDb.update(id, input),
  remove: (id: string): Promise<void> => autoPostingsDb.remove(id),
};
