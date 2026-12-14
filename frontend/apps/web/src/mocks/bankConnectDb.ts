import type { BankBalanceInfo, BankTransaction } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { bankAccountsDb } from './bankAccountsDb';
import { cashDb } from './cashDb';
import { delay } from './delay';

const BANK_ONLY_FROM = '2026-01-01';

const hashOf = (text: string) => [...text].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 100003, 11);

/** Giao dịch chỉ ngân hàng có: phí quản lý tài khoản cuối tháng, lãi tiền gửi ngày 25. Chưa ghi sổ. */
function bankOnly(accountId: string, to: string): Omit<BankTransaction, 'balance'>[] {
  const out: Omit<BankTransaction, 'balance'>[] = [];
  for (let month = dayjs(BANK_ONLY_FROM); !month.isAfter(dayjs(to)); month = month.add(1, 'month')) {
    const key = month.format('YYYY-MM');
    const interest = month.date(25).format(ISO_DATE);
    const fee = month.endOf('month').format(ISO_DATE);
    if (interest <= to) out.push({ id: `${accountId}-int-${key}`, date: interest, content: 'Lãi tiền gửi không kỳ hạn', debit: 0, credit: 800 + (hashOf(accountId + key) % 1700), voucherNo: '', booked: false });
    if (fee <= to) out.push({ id: `${accountId}-fee-${key}`, date: fee, content: 'Phí quản lý tài khoản', debit: 11_000, credit: 0, voucherNo: '', booked: false });
  }
  return out;
}

async function find(accountId: string) {
  const account = (await bankAccountsDb.list()).find((a) => a.id === accountId);
  if (!account) throw new Error('Không tìm thấy tài khoản ngân hàng.');
  return account;
}

export const bankConnectDb = {
  async balance(accountId: string): Promise<BankBalanceInfo> {
    await delay(500);
    const account = await find(accountId);
    const today = dayjs().format(ISO_DATE);
    const extra = bankOnly(accountId, today);
    const bookBalance = await cashDb.balance('bank', today, accountId);
    const unbookedNet = extra.reduce((sum, t) => sum + t.credit - t.debit, 0);
    return {
      accountId,
      accountNumber: account.accountNumber,
      bankName: account.bankName,
      holder: account.holder,
      queriedAt: dayjs().format('DD/MM/YYYY HH:mm:ss'),
      bookBalance,
      bankBalance: bookBalance + unbookedNet,
      unbookedNet,
      unbookedCount: extra.length,
    };
  },

  async history(accountId: string, from: string, to: string): Promise<BankTransaction[]> {
    await delay(500);
    await find(accountId);
    const booked = (await cashDb.list({ method: 'bank', from, to, bankAccountId: accountId })).map((r) => {
      const incoming = r.source === 'bankTransfer' ? r.toBankAccountId === accountId : r.kind === 'receipt';
      return {
        id: `${r.source}-${r.id}`,
        date: r.postingDate,
        content: r.description || r.partnerName || r.docLabel,
        debit: incoming ? 0 : r.amount,
        credit: incoming ? r.amount : 0,
        voucherNo: r.voucherNo,
        booked: true,
      };
    });
    const extra = bankOnly(accountId, to).filter((t) => t.date >= from);
    const opening = (await cashDb.balance('bank', dayjs(from).subtract(1, 'day').format(ISO_DATE), accountId)) + bankOnly(accountId, dayjs(from).subtract(1, 'day').format(ISO_DATE)).reduce((s, t) => s + t.credit - t.debit, 0);
    let balance = opening;
    return [...booked, ...extra]
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
      .map((t) => {
        balance += t.credit - t.debit;
        return { ...t, balance };
      });
  },
};

