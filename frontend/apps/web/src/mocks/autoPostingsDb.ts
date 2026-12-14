import { uid, type AutoPosting, type AutoPostingInput } from '@foodland/shared';
import { autoPostingsSeed } from './accountsSeed';
import { clone, delay } from './delay';

let postings: AutoPosting[] = autoPostingsSeed();

function find(id: string): AutoPosting {
  const found = postings.find((p) => p.id === id);
  if (!found) throw new Error('Không tìm thấy định khoản tự động.');
  return found;
}

function assertValid(input: AutoPostingInput, exceptId?: string) {
  if (!input.docType) throw new Error('Chọn loại chứng từ.');
  if (!input.name.trim()) throw new Error('Nhập tên định khoản.');
  if (postings.some((p) => p.id !== exceptId && p.docType === input.docType && p.name.trim().toLowerCase() === input.name.trim().toLowerCase())) {
    throw new Error(`Định khoản "${input.name.trim()}" đã có ở loại chứng từ này.`);
  }
}

export const autoPostingsDb = {
  usesAccount: (code: string) => postings.some((p) => p.debitAccount === code || p.creditAccount === code),
  renameAccount(from: string, to: string) {
    postings = postings.map((p) => ({ ...p, debitAccount: p.debitAccount === from ? to : p.debitAccount, creditAccount: p.creditAccount === from ? to : p.creditAccount }));
  },

  async list(): Promise<AutoPosting[]> {
    await delay(60);
    return clone(postings);
  },

  async create(input: AutoPostingInput): Promise<AutoPosting> {
    await delay();
    assertValid(input);
    const created: AutoPosting = { ...input, name: input.name.trim(), id: `ap-${uid()}` };
    postings = [...postings, created];
    return clone(created);
  },

  async update(id: string, input: AutoPostingInput): Promise<AutoPosting> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: AutoPosting = { ...input, name: input.name.trim(), id };
    postings = postings.map((p) => (p.id === id ? updated : p));
    return clone(updated);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    postings = postings.filter((p) => p.id !== id);
  },
};
