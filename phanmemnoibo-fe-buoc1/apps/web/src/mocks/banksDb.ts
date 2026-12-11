import { uid, type Bank, type BankInput } from '@foodland/shared';
import { bankAccountsDb } from './bankAccountsDb';
import { banksSeed } from './banksSeed';
import { clone, delay } from './delay';

let banks: Bank[] = banksSeed();

function find(id: string): Bank {
  const found = banks.find((b) => b.id === id);
  if (!found) throw new Error('Không tìm thấy ngân hàng.');
  return found;
}

function assertValid(input: BankInput, exceptId?: string) {
  if (!input.shortName.trim()) throw new Error('Nhập tên viết tắt.');
  if (!input.fullName.trim()) throw new Error('Nhập tên đầy đủ.');
  if (banks.some((b) => b.id !== exceptId && b.shortName.toLowerCase() === input.shortName.trim().toLowerCase())) {
    throw new Error(`Tên viết tắt "${input.shortName}" đã tồn tại.`);
  }
}

export const banksDb = {
  async list(): Promise<Bank[]> {
    await delay(60);
    return clone([...banks].sort((a, b) => a.shortName.localeCompare(b.shortName)));
  },
  async create(input: BankInput): Promise<Bank> {
    await delay();
    assertValid(input);
    const created: Bank = { ...input, id: `bk-${uid()}` };
    banks = [...banks, created];
    return clone(created);
  },
  async update(id: string, input: BankInput): Promise<Bank> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: Bank = { ...input, id };
    banks = banks.map((b) => (b.id === id ? updated : b));
    bankAccountsDb.renameBank(id, updated.fullName);
    return clone(updated);
  },
  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    find(id);
    banks = banks.map((b) => (b.id === id ? { ...b, isActive } : b));
  },
  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    if (bankAccountsDb.usesBank(id)) throw new Error('Ngân hàng đang có tài khoản của công ty, không thể xóa. Hãy tích "Ngừng theo dõi".');
    banks = banks.filter((b) => b.id !== id);
  },
};
