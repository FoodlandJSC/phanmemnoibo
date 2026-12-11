import { uid, type Account, type AccountInput } from '@foodland/shared';
import { accountsSeed } from './accountsSeed';
import { autoPostingsDb } from './autoPostingsDb';
import { closingAccountsDb } from './closingAccountsDb';
import { clone, delay } from './delay';
import { defaultAccountsDb } from './defaultAccountsDb';
import { assetTypesUseAccount, renameAssetTypeAccount } from './fixedAssetTypesDb';
import { openingUsesAccount, renameOpeningAccount } from './openingStore';

let accounts: Account[] = accountsSeed();

function find(id: string): Account {
  const found = accounts.find((a) => a.id === id);
  if (!found) throw new Error('Không tìm thấy tài khoản.');
  return found;
}

function assertValid(input: AccountInput, exceptId?: string) {
  const code = input.code.trim();
  if (!code) throw new Error('Nhập số tài khoản.');
  if (!input.name.trim()) throw new Error('Nhập tên tài khoản.');
  if (accounts.some((a) => a.id !== exceptId && a.code.toLowerCase() === code.toLowerCase())) throw new Error(`Số tài khoản "${code}" đã tồn tại.`);
  // TK tổng hợp không được là chính nó hoặc tài khoản con cháu của nó.
  let parentId = input.parentId;
  while (parentId) {
    if (parentId === exceptId) throw new Error('Không thể đặt tài khoản vào chính nó hoặc tài khoản con của nó.');
    parentId = find(parentId).parentId;
  }
}

const usedElsewhere = (code: string) => openingUsesAccount(code) || assetTypesUseAccount(code) || closingAccountsDb.usesAccount(code) || autoPostingsDb.usesAccount(code) || defaultAccountsDb.usesAccount(code);

export const accountsDb = {
  async list(): Promise<Account[]> {
    await delay(60);
    return clone(accounts);
  },

  async create(input: AccountInput): Promise<Account> {
    await delay();
    assertValid(input);
    const created: Account = { ...input, code: input.code.trim(), name: input.name.trim(), id: `ac-${uid()}` };
    accounts = [...accounts, created];
    return clone(created);
  },

  async update(id: string, input: AccountInput): Promise<Account> {
    await delay();
    const current = find(id);
    assertValid(input, id);
    const code = input.code.trim();
    // [GIẢ ĐỊNH] Số tài khoản được lưu thẳng ở các danh mục khác nên đổi số thì đổi theo ở đó.
    if (current.code !== code) {
      closingAccountsDb.renameAccount(current.code, code);
      autoPostingsDb.renameAccount(current.code, code);
      defaultAccountsDb.renameAccount(current.code, code);
      renameOpeningAccount(current.code, code);
      renameAssetTypeAccount(current.code, code);
    }
    const updated: Account = { ...input, code, name: input.name.trim(), id };
    accounts = accounts.map((a) => (a.id === id ? updated : a));
    return clone(updated);
  },

  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    find(id);
    accounts = accounts.map((a) => (a.id === id ? { ...a, isActive } : a));
  },

  /** [GIẢ ĐỊNH] Không xóa tài khoản còn tài khoản con hoặc đang dùng ở kết chuyển, định khoản tự động, tài khoản ngầm định, số dư đầu kỳ. */
  async remove(id: string): Promise<void> {
    await delay();
    const current = find(id);
    if (accounts.some((a) => a.parentId === id)) throw new Error('Tài khoản đang có tài khoản con, không thể xóa. Hãy xóa tài khoản con trước.');
    if (usedElsewhere(current.code)) throw new Error('Tài khoản đang được dùng ở Tài khoản kết chuyển, Định khoản tự động, Tài khoản ngầm định, Loại tài sản cố định hoặc có số dư đầu kỳ, không thể xóa. Hãy tích "Ngừng theo dõi".');
    accounts = accounts.filter((a) => a.id !== id);
  },
};
