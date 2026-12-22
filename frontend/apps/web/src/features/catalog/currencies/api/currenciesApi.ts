import type { Currency, ExchangeRate } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const RATE_BANKS = ['Vietcombank', 'BIDV', 'VietinBank', 'Techcombank', 'MB'] as const;
export type RateBank = (typeof RATE_BANKS)[number];

type CurrencyInput = Omit<Currency, 'id'>;
const path = (id: string) => `/currencies/${encodeURIComponent(id)}`;

export const currenciesApi = {
  list: () => http.get<Currency[]>('/currencies'),
  create: (input: CurrencyInput) => http.post<Currency>('/currencies', input),
  update: (id: string, input: CurrencyInput) => http.put<Currency>(path(id), input),
  setActive: (id: string, isActive: boolean) => http.put<void>(`${path(id)}/active`, { isActive }),
  remove: (id: string) => http.delete<void>(path(id)),
  /** Chưa có nguồn tỷ giá của ngân hàng: báo lỗi thay vì sinh số. */
  fetchRate: async (_code: string, bank: RateBank): Promise<ExchangeRate> => {
    throw new Error(`Chưa kết nối tỷ giá của ${bank}. Hãy chọn "Tự nhập tỷ giá".`);
  },
};
