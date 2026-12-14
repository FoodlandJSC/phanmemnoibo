import { CASH_DENOMINATIONS, cashCountDenominationAmount, type CashCount } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';

const day = (back: number) => dayjs().subtract(back, 'day').format(ISO_DATE);

/** Số tờ theo từng mệnh giá (1.000 đến 500.000), dữ liệu mẫu. */
function denominations(quantities: number[], id: string) {
  return CASH_DENOMINATIONS.map((denomination, i) => {
    const quantity = quantities[i] ?? 0;
    return { id: `${id}-${denomination}`, denomination, quantity, amount: cashCountDenominationAmount({ denomination, quantity }), note: '' };
  });
}

/** Hai biên bản mẫu: một có chênh lệch chưa xử lý, một khớp sổ. */
function seed(): CashCount[] {
  return [
    {
      id: 'cc-sample-2',
      countNo: 'KKQ00002',
      countDate: day(1),
      countTime: '16:30:00',
      toDate: day(1),
      currencyCode: 'VND',
      purpose: 'Kiểm kê cuối ngày (mẫu)',
      referenceNote: '',
      bookBalance: 100_857_500,
      denominations: denominations([20, 15, 30, 40, 60, 80, 400, 200, 150], 'cc2'),
      members: [{ id: 'cc2-m1', fullName: 'Nguyễn Văn A (mẫu)', jobTitle: 'Thủ quỹ', representative: 'Phòng kế toán' }],
      reason: '',
      conclusion: '',
      isResolved: false,
      adjustVoucherId: null,
    },
    {
      id: 'cc-sample-1',
      countNo: 'KKQ00001',
      countDate: day(8),
      countTime: '09:00:00',
      toDate: day(8),
      currencyCode: 'VND',
      purpose: 'Kiểm kê định kỳ (mẫu)',
      referenceNote: '',
      bookBalance: 100_000_000,
      denominations: denominations([0, 0, 0, 0, 0, 0, 1000, 0, 0], 'cc1'),
      members: [],
      reason: 'Khớp sổ',
      conclusion: 'Không có chênh lệch',
      isResolved: true,
      adjustVoucherId: null,
    },
  ];
}

/** Biên bản kiểm kê quỹ, trong bộ nhớ. */
export const cashCountStore = { counts: seed() };
