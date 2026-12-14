import type { ExchangeRate } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { delay } from './delay';

/**
 * Giả lập "Tự động lấy tỷ giá theo ngân hàng" `[GIẢ ĐỊNH]`: chưa kết nối ngân hàng thật nên tỷ giá sinh từ bảng tỷ giá gốc
 * theo mã loại tiền, dao động nhẹ theo ngày và lệch nhẹ giữa các ngân hàng.
 */
export const RATE_BANKS = ['Vietcombank', 'BIDV', 'VietinBank', 'Techcombank', 'MB'] as const;
export type RateBank = (typeof RATE_BANKS)[number];

const BASE: Record<string, number> = { USD: 25_300, EUR: 27_600, JPY: 166, GBP: 32_100, CNY: 3_480, KRW: 18.4, SGD: 19_000, AUD: 16_700, THB: 740, CAD: 18_600, HKD: 3_240 };

const hashOf = (text: string) => [...text].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 100003, 17);

export const exchangeRateFeedDb = {
  async fetch(code: string, bank: RateBank): Promise<ExchangeRate> {
    await delay(500);
    const upper = code.trim().toUpperCase();
    if (!upper) throw new Error('Nhập mã loại tiền trước khi lấy tỷ giá.');
    if (upper === 'VND') throw new Error('VND là đồng tiền hạch toán, không có tỷ giá.');
    const today = dayjs().format(ISO_DATE);
    const base = BASE[upper] ?? 1_000 + (hashOf(upper) % 24_000);
    const wobble = 1 + ((hashOf(upper + today) % 61) - 30) / 10_000;
    const spread = 1 + (hashOf(bank) % 7) / 10_000;
    const mid = base * wobble * spread;
    const round = (value: number) => (base < 100 ? Math.round(value * 100) / 100 : Math.round(value));
    return {
      id: `rate-${upper}-${today}-${bank}`,
      buy: round(mid * 0.9985),
      sell: round(mid * 1.0035),
      effectiveDate: today,
      updatedAt: dayjs().format('DD/MM/YYYY HH:mm'),
      note: `Lấy tự động từ ${bank}`,
    };
  },
};
