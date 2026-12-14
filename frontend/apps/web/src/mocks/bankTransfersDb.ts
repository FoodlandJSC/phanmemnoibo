import {
  BANK_ACCOUNT,
  uid,
  type BankTransfer,
  type BankTransferInput,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';

const day = (back: number) => dayjs().subtract(back, 'day').format(ISO_DATE);

function seed(): BankTransfer[] {
  return [
    {
      id: 'bt-sample-1',
      transferNo: 'CTNB0773',
      postingDate: day(2),
      voucherDate: day(2),
      fromAccountId: 'ba-1',
      toAccountId: 'ba-2',
      reason: 'Chuyển vốn giữa hai tài khoản (mẫu)',
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      lines: [{ id: 'bt-sample-1-l', description: 'Chuyển tiền nội bộ (mẫu)', debitAccount: BANK_ACCOUNT, creditAccount: BANK_ACCOUNT, amount: 5_000_000, project: '' }],
    },
  ];
}

/** Phiếu Chuyển tiền nội bộ, trong bộ nhớ. */
export const bankTransferStore = { transfers: seed() };

function find(id: string): BankTransfer {
  const found = bankTransferStore.transfers.find((t) => t.id === id);
  if (!found) throw new Error('Không tìm thấy phiếu chuyển tiền nội bộ.');
  return found;
}

function assertValid(input: BankTransferInput, exceptId?: string) {
  const no = input.transferNo.trim();
  if (!no) throw new Error('Nhập số chứng từ.');
  if (bankTransferStore.transfers.some((t) => t.id !== exceptId && t.transferNo.toLowerCase() === no.toLowerCase())) throw new Error(`Số chứng từ "${no}" đã tồn tại.`);
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');
  if (!input.fromAccountId) throw new Error('Chọn tài khoản đi.');
  if (!input.toAccountId) throw new Error('Chọn tài khoản đến.');
  if (input.fromAccountId === input.toAccountId) throw new Error('Tài khoản đi và tài khoản đến phải khác nhau.');
  if (input.lines.length === 0) throw new Error('Phiếu cần có ít nhất một dòng chi tiết.');
  for (const line of input.lines) {
    if (!line.debitAccount || !line.creditAccount) throw new Error('Mọi dòng phải có TK Nợ và TK Có.');
    if (!(Number(line.amount) > 0)) throw new Error('Số tiền của các dòng phải lớn hơn 0.');
  }
}

export const bankTransfersDb = {
  async get(id: string): Promise<BankTransfer> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: BankTransferInput): Promise<BankTransfer> {
    await delay();
    assertValid(input);
    const created: BankTransfer = { ...input, id: `bt-${uid()}`, transferNo: input.transferNo.trim() };
    bankTransferStore.transfers = [created, ...bankTransferStore.transfers];
    return clone(created);
  },

  async update(id: string, input: BankTransferInput): Promise<BankTransfer> {
    await delay();
    find(id);
    assertValid(input, id);
    const updated: BankTransfer = { ...input, id, transferNo: input.transferNo.trim() };
    bankTransferStore.transfers = bankTransferStore.transfers.map((t) => (t.id === id ? updated : t));
    return clone(updated);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    bankTransferStore.transfers = bankTransferStore.transfers.filter((t) => t.id !== id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh CTNB + 4 chữ số theo ảnh (CTNB0774); sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('CTNB', 4, 773, bankTransferStore.transfers.map((t) => t.transferNo));
  },
};

