import { describe, expect, it } from 'vitest';
import type { ItemStat } from '@foodland/shared';
import { classifyItems } from '../src/modules/reports/engine/salesAnalyticsDb';

const stat = (itemId: string, profit: number | null, prevProfit: number | null): ItemStat => ({
  itemId, code: itemId, name: itemId, unit: 'kg', categoryName: '', quantity: 0, prevQuantity: 0, revenue: 0, prevRevenue: 0,
  profit, prevProfit, cost: null, prevCost: null, avgPrice: null, prevAvgPrice: null, avgCost: null, prevAvgCost: null, uncostedRevenue: 0, bcg: null, orders: 0, customers: 0, lastDate: '2026-12-01',
});

describe('phân loại mặt hàng theo lợi nhuận', () => {
  it('chia bốn loại (lãi cao, bán đều, đang tăng trưởng, lãi thấp/bán ít) và bỏ qua hàng chưa có giá nhập', () => {
    // 10 mặt hàng có giá nhập: 20% đầu = 2 mặt hàng lợi nhuận lớn nhất.
    const rows = [
      stat('A', 1000, 500), // cao, tăng
      stat('B', 900, 900), // cao, không tăng
      stat('C', 100, 50), // thấp, tăng
      stat('D', 80, 200), // thấp, giảm
      stat('E', 70, null), // thấp, mới có lợi nhuận → tăng
      stat('F', 60, 60),
      stat('G', 50, 60),
      stat('H', 40, 60),
      stat('I', 30, 60),
      stat('J', null, 40), // kỳ này không bán, kỳ trước có lãi → thấp, giảm
      stat('K', null, null), // chưa có giá nhập
    ];
    const byId = Object.fromEntries(classifyItems(rows).map((r) => [r.itemId, r.bcg]));
    expect(byId).toMatchObject({ A: 'star', B: 'cow', C: 'question', D: 'dog', E: 'question', F: 'dog', J: 'dog', K: null });
  });

  it('lợi nhuận không dương thì không thể là lợi nhuận cao', () => {
    const byId = Object.fromEntries(classifyItems([stat('A', -10, -50), stat('B', 0, 0)]).map((r) => [r.itemId, r.bcg]));
    expect(byId).toEqual({ A: 'question', B: 'dog' });
  });
});
