import { uid, type DefaultAccount, type DefaultAccountInput } from '@foodland/shared';
import { defaultAccountsSeed } from './accountsSeed';
import { clone, delay } from './delay';

let defaults: DefaultAccount[] = defaultAccountsSeed();

function find(id: string): DefaultAccount {
  const found = defaults.find((d) => d.id === id);
  if (!found) throw new Error('Không tìm thấy loại chứng từ.');
  return found;
}

function assertValid(input: DefaultAccountInput, exceptId?: string) {
  const name = input.name.trim();
  if (!name) throw new Error('Nhập tên loại chứng từ.');
  if (defaults.some((d) => d.id !== exceptId && d.name.toLowerCase() === name.toLowerCase())) throw new Error(`Loại chứng từ "${name}" đã tồn tại.`);
  for (const detail of input.details) {
    if (!detail.column.trim()) throw new Error('Mỗi dòng chi tiết cần có tên cột.');
    // TK ngầm định nằm trong danh sách lọc nếu có lọc.
    if (detail.defaultAccount && detail.filterAccounts.length > 0 && !detail.filterAccounts.includes(detail.defaultAccount)) {
      throw new Error(`TK ngầm định "${detail.defaultAccount}" của cột "${detail.column}" không nằm trong danh sách lọc tài khoản.`);
    }
  }
}

const normalize = (input: DefaultAccountInput): DefaultAccountInput => ({
  name: input.name.trim(),
  details: input.details.map((d) => ({ ...d, column: d.column.trim() })),
});

export const defaultAccountsDb = {
  usesAccount: (code: string) => defaults.some((d) => d.details.some((x) => x.defaultAccount === code || x.filterAccounts.includes(code))),
  renameAccount(from: string, to: string) {
    defaults = defaults.map((d) => ({
      ...d,
      details: d.details.map((x) => ({
        ...x,
        defaultAccount: x.defaultAccount === from ? to : x.defaultAccount,
        filterAccounts: x.filterAccounts.map((a) => (a === from ? to : a)),
      })),
    }));
  },

  async list(): Promise<DefaultAccount[]> {
    await delay(60);
    return clone(defaults);
  },

  async create(input: DefaultAccountInput): Promise<DefaultAccount> {
    await delay();
    assertValid(input);
    const created: DefaultAccount = { ...normalize(input), id: `da-${uid()}` };
    defaults = [...defaults, created];
    return clone(created);
  },

  async update(id: string, input: DefaultAccountInput): Promise<DefaultAccount> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: DefaultAccount = { ...normalize(input), id };
    defaults = defaults.map((d) => (d.id === id ? updated : d));
    return clone(updated);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    defaults = defaults.filter((d) => d.id !== id);
  },
};
