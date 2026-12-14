import type { BankBalanceInfo, BankTransaction, CompanyBankAccount, CompanyBankAccountInput } from '@foodland/shared';
import { bankAccountsDb } from '@/mocks/bankAccountsDb';
import { bankConnectDb } from '@/mocks/bankConnectDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const bankAccountsApi = {
  list: (): Promise<CompanyBankAccount[]> => bankAccountsDb.list(),
  create: (input: CompanyBankAccountInput): Promise<CompanyBankAccount> => bankAccountsDb.create(input),
  update: (id: string, input: CompanyBankAccountInput): Promise<CompanyBankAccount> => bankAccountsDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => bankAccountsDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => bankAccountsDb.remove(id),
  /** Tra cứu qua ngân hàng điện tử (mô phỏng). */
  lookupBalance: (id: string): Promise<BankBalanceInfo> => bankConnectDb.balance(id),
  lookupHistory: (id: string, from: string, to: string): Promise<BankTransaction[]> => bankConnectDb.history(id, from, to),
};
