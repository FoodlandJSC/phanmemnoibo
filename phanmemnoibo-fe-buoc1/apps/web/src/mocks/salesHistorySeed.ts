import type { ID, ISODate } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, ITEMS_SEED } from './catalogSeed';
import { mulberry32 } from './random';

/**
 * Lịch sử bán hàng mẫu cho các trang thống kê (khoảng 6 tháng). Chỉ là bản lưu gọn, KHÔNG phải chứng từ
 * bán: không có ở danh sách Bán hàng, Kho, Công nợ, Giao nhận. Lịch sử thật sẽ được nhập lại từ MISA sau.
 */
export interface HistoryOrder {
  id: ID;
  number: string;
  date: ISODate;
  customerId: ID;
  salesPersonId: ID;
  lines: { itemId: ID; quantity: number; /** Chưa thuế, sau chiết khấu. */ revenue: number; /** Giá vốn gồm VAT. */ cost: number }[];
}

/** Mỗi khách mua trong một khoảng thời gian, cách nhau vài ngày; để thấy khách mới, khách mất, khách quay lại. */
const PATTERNS: Record<string, { from: number; to: number; gap: [number, number] }> = {
  'cu-01': { from: 175, to: 8, gap: [6, 9] },
  'cu-02': { from: 170, to: 8, gap: [7, 11] },
  'cu-03': { from: 160, to: 8, gap: [9, 14] },
  'cu-04': { from: 150, to: 8, gap: [8, 12] },
  'cu-05': { from: 175, to: 8, gap: [14, 20] },
  // Khách mới trong 2 tháng nay.
  'cu-06': { from: 60, to: 8, gap: [7, 10] },
  'cu-07': { from: 175, to: 8, gap: [25, 40] },
  // Khách mới trong tháng nay.
  'cu-08': { from: 25, to: 8, gap: [5, 8] },
  // Mua đều rồi ngừng hơn 2 tháng nay: khách đã mất.
  'cu-09': { from: 175, to: 70, gap: [10, 16] },
};

const items = ITEMS_SEED.filter((i) => i.type !== 'service' && i.isActive);
const round = (value: number, step: number) => Math.round(value / step) * step;

function build(): HistoryOrder[] {
  const rnd = mulberry32(2026);
  const staff = ['em-01', 'em-02', 'em-03', 'em-04', 'em-05', 'em-06', 'em-07', 'em-08'];
  const orders: HistoryOrder[] = [];
  const today = dayjs();

  for (const customer of CUSTOMERS_SEED) {
    const pattern = PATTERNS[customer.id];
    if (!pattern) continue;
    // Mỗi khách quen mua vài mặt hàng; mặt hàng đứng đầu danh sách được mua nhiều hơn.
    const liked = [...items].sort(() => rnd() - 0.5).slice(0, 4 + Math.floor(rnd() * 3));
    let day = pattern.from;
    while (day >= pattern.to) {
      const lines = liked
        .filter((_, index) => rnd() < 0.75 - index * 0.1)
        .map((item) => {
          const quantity = item.unit === 'Kg' ? 5 + Math.floor(rnd() * 26) : 1 + Math.floor(rnd() * (item.unit === 'Thùng' ? 6 : 18));
          const price = round(item.salePrice1 * (0.94 + rnd() * 0.12), 500);
          const revenue = quantity * price;
          const cost = Math.round(quantity * item.purchasePrice * (1 + (item.vatRate ?? 0) / 100) * (0.98 + rnd() * 0.04));
          return { itemId: item.id, quantity, revenue, cost };
        });
      if (lines.length === 0) lines.push({ itemId: liked[0]!.id, quantity: 2, revenue: 2 * liked[0]!.salePrice1, cost: Math.round(2 * liked[0]!.purchasePrice) });
      orders.push({
        id: `hist-${orders.length + 1}`,
        number: `B05${String(orders.length + 1).padStart(4, '0')}`,
        date: today.subtract(day, 'day').format(ISO_DATE),
        customerId: customer.id,
        // Đơn mẫu do đúng nhân viên phụ trách khách lên.
        salesPersonId: customer.salesPersonId ?? staff[0]!,
        lines,
      });
      day -= pattern.gap[0] + Math.floor(rnd() * (pattern.gap[1] - pattern.gap[0] + 1));
    }
  }
  return orders.sort((a, b) => a.date.localeCompare(b.date));
}

export const SALES_HISTORY: HistoryOrder[] = build();
