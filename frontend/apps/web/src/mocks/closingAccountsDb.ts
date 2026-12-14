import { uid, type ClosingAccount, type ClosingAccountInput } from '@foodland/shared';
import { closingsSeed } from './accountsSeed';
import { clone, delay } from './delay';

let closings: ClosingAccount[] = closingsSeed();

function find(id: string): ClosingAccount {
  const found = closings.find((c) => c.id === id);
  if (!found) throw new Error('Không tìm thấy tài khoản kết chuyển.');
  return found;
}

function assertValid(input: ClosingAccountInput, exceptId?: string) {
  if (!input.code.trim()) throw new Error('Nhập mã kết chuyển.');
  if (closings.some((c) => c.id !== exceptId && c.code.toLowerCase() === input.code.trim().toLowerCase())) {
    throw new Error(`Mã kết chuyển "${input.code}" đã tồn tại.`);
  }
  if (!input.fromAccount) throw new Error('Chọn tài khoản kết chuyển từ.');
  if (!input.toAccount) throw new Error('Chọn tài khoản kết chuyển đến.');
  if (input.fromAccount === input.toAccount) throw new Error('Tài khoản kết chuyển từ và đến phải khác nhau.');
  if (!(Number(input.order) > 0)) throw new Error('Thứ tự kết chuyển phải lớn hơn 0.');
}

const sortKey = (c: ClosingAccount) => `${c.type === 'businessResult' ? '0' : '1'}${String(c.order).padStart(6, '0')}${c.code}`;

export const closingAccountsDb = {
  usesAccount: (code: string) => closings.some((c) => c.fromAccount === code || c.toAccount === code),
  renameAccount(from: string, to: string) {
    closings = closings.map((c) => ({ ...c, fromAccount: c.fromAccount === from ? to : c.fromAccount, toAccount: c.toAccount === from ? to : c.toAccount }));
  },

  async list(): Promise<ClosingAccount[]> {
    await delay(60);
    return clone([...closings].sort((a, b) => sortKey(a).localeCompare(sortKey(b))));
  },

  async create(input: ClosingAccountInput): Promise<ClosingAccount> {
    await delay();
    assertValid(input);
    const created: ClosingAccount = { ...input, code: input.code.trim(), id: `cl-${uid()}` };
    closings = [...closings, created];
    return clone(created);
  },

  async update(id: string, input: ClosingAccountInput): Promise<ClosingAccount> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: ClosingAccount = { ...input, code: input.code.trim(), id };
    closings = closings.map((c) => (c.id === id ? updated : c));
    return clone(updated);
  },

  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    find(id);
    closings = closings.map((c) => (c.id === id ? { ...c, isActive } : c));
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    closings = closings.filter((c) => c.id !== id);
  },
};
