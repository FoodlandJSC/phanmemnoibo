import { uid, type CompanyBankAccount, type CompanyBankAccountInput } from '@foodland/shared';
import { bankAccountsSeed } from './banksSeed';
import { bankTransferStore } from './bankTransfersDb';
import { cashStore } from './cashStore';
import { clone, delay } from './delay';
import { openingStore } from './openingStore';

/** Tài khoản ngân hàng của công ty (`fund_account` loại BANK). */
let accounts: CompanyBankAccount[] = bankAccountsSeed();

function find(id: string): CompanyBankAccount {
  const found = accounts.find((a) => a.id === id);
  if (!found) throw new Error('Không tìm thấy tài khoản ngân hàng.');
  return found;
}

function assertValid(input: CompanyBankAccountInput, exceptId?: string) {
  if (!input.accountNumber.trim()) throw new Error('Nhập số tài khoản.');
  if (!input.bankId) throw new Error('Chọn ngân hàng.');
  if (accounts.some((a) => a.id !== exceptId && a.accountNumber.toLowerCase() === input.accountNumber.trim().toLowerCase())) {
    throw new Error(`Số tài khoản "${input.accountNumber}" đã tồn tại.`);
  }
}

export const bankAccountsDb = {
  usesBank: (bankId: string) => accounts.some((a) => a.bankId === bankId),
  renameBank(bankId: string, bankName: string) {
    accounts = accounts.map((a) => (a.bankId === bankId ? { ...a, bankName } : a));
  },
  async list(): Promise<CompanyBankAccount[]> {
    await delay(60);
    return clone(accounts);
  },
  async create(input: CompanyBankAccountInput): Promise<CompanyBankAccount> {
    await delay();
    assertValid(input);
    const created: CompanyBankAccount = { ...input, accountNumber: input.accountNumber.trim(), id: `ba-${uid()}` };
    accounts = [...accounts, created];
    return clone(created);
  },
  async update(id: string, input: CompanyBankAccountInput): Promise<CompanyBankAccount> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: CompanyBankAccount = { ...input, accountNumber: input.accountNumber.trim(), id };
    accounts = accounts.map((a) => (a.id === id ? updated : a));
    return clone(updated);
  },
  async setActive(id: string, isActive: boolean): Promise<void> {
    await delay();
    find(id);
    accounts = accounts.map((a) => (a.id === id ? { ...a, isActive } : a));
  },
  /** Không xóa tài khoản đã có phiếu tiền gửi hoặc chuyển tiền nội bộ. */
  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    const used = cashStore.vouchers.some((v) => v.bankAccountId === id) || bankTransferStore.transfers.some((t) => t.fromAccountId === id || t.toAccountId === id) || openingStore.banks.some((x) => x.bankAccountId === id);
    if (used) throw new Error('Tài khoản đã có chứng từ, không thể xóa. Hãy tích "Ngừng theo dõi".');
    accounts = accounts.filter((a) => a.id !== id);
  },
};

export const bankAccountNumberOf = (id: string | null) => accounts.find((a) => a.id === id)?.accountNumber ?? '';
