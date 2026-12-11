import type { Bank, BankInput } from '@foodland/shared';
import { banksDb } from '@/mocks/banksDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const banksApi = {
  list: (): Promise<Bank[]> => banksDb.list(),
  create: (input: BankInput): Promise<Bank> => banksDb.create(input),
  update: (id: string, input: BankInput): Promise<Bank> => banksDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => banksDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => banksDb.remove(id),
};
