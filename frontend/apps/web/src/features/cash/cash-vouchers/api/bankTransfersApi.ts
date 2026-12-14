import type { BankTransfer, BankTransferInput } from '@foodland/shared';
import { bankTransfersDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const bankTransfersApi = {
  get: (id: string): Promise<BankTransfer> => bankTransfersDb.get(id),
  create: (input: BankTransferInput): Promise<BankTransfer> => bankTransfersDb.create(input),
  update: (id: string, input: BankTransferInput): Promise<BankTransfer> => bankTransfersDb.update(id, input),
  remove: (id: string): Promise<void> => bankTransfersDb.remove(id),
  nextNo: (): Promise<string> => bankTransfersDb.nextNo(),
};
