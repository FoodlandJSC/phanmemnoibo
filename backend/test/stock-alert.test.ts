import { describe, expect, it } from 'vitest';
import { compareStockAlert, stockAlertOf, type StockRow, type StockWarning } from '@foodland/shared';

const row = (warnings: StockWarning[], extra: Partial<StockRow> = {}) =>
  ({ warnings, quantity: 5, minStock: 0, waitingQuantity: 0, nearestExpiry: null, ...extra }) as Pick<StockRow, 'warnings' | 'quantity' | 'minStock' | 'waitingQuantity' | 'nearestExpiry'>;

describe('mức cảnh báo tồn kho', () => {
  it('phân mức đỏ, vàng, bình thường, hết hàng', () => {
    expect(stockAlertOf(row(['negative'], { quantity: -2 })).level).toBe('critical');
    expect(stockAlertOf(row(['expired'])).level).toBe('critical');
    expect(stockAlertOf(row(['waiting'], { waitingQuantity: 3 })).level).toBe('critical');
    expect(stockAlertOf(row(['out', 'belowMin'], { quantity: 0, minStock: 10 })).level).toBe('critical');
    expect(stockAlertOf(row(['belowMin'], { minStock: 10 })).level).toBe('warning');
    expect(stockAlertOf(row(['expiring'])).level).toBe('warning');
    expect(stockAlertOf(row([])).level).toBe('ok');
    expect(stockAlertOf(row(['out'], { quantity: 0 })).level).toBe('empty');
  });

  it('nhiều cảnh báo thì lấy cái nặng nhất làm nhãn và đếm phần còn lại', () => {
    const alert = stockAlertOf(row(['expiring', 'expired']));
    expect(alert).toMatchObject({ level: 'critical', label: 'Đã hết hạn', more: 1 });
  });

  it('xếp đỏ, vàng, bình thường rồi hết hàng; cùng loại thì nặng hơn trước', () => {
    const items = [
      { name: 'hết hàng', a: stockAlertOf(row(['out'], { quantity: 0 })) },
      { name: 'bình thường', a: stockAlertOf(row([])) },
      { name: 'vàng hạn', a: stockAlertOf(row(['expiring'], { nearestExpiry: '2027-01-10' })) },
      { name: 'hết hạn mới', a: stockAlertOf(row(['expired'], { nearestExpiry: '2026-12-01' })) },
      { name: 'hết hạn cũ', a: stockAlertOf(row(['expired'], { nearestExpiry: '2020-04-07' })) },
      { name: 'tồn âm', a: stockAlertOf(row(['negative'], { quantity: -5 })) },
      { name: 'dưới tối thiểu', a: stockAlertOf(row(['belowMin'], { quantity: 2, minStock: 10 })) },
    ];
    expect(items.sort((x, y) => compareStockAlert(x.a, y.a)).map((i) => i.name)).toEqual([
      'tồn âm',
      'hết hạn cũ',
      'hết hạn mới',
      'dưới tối thiểu',
      'vàng hạn',
      'bình thường',
      'hết hàng',
    ]);
  });
});
