import { describe, expect, it } from 'vitest';
import { debtLevelOf, levelOfDays, overdueDaysOf, type DebtDoc } from '@foodland/shared';

const doc = (dueDate: string | null, outstanding: number) => ({ dueDate, outstanding }) as DebtDoc;
const row = (balance: number, docs: DebtDoc[]) => ({ balance, docs });

describe('mức độ quá hạn của công nợ', () => {
  it('đổi số ngày quá hạn thành xanh, vàng, đỏ', () => {
    expect([0, 1, 30, 31].map(levelOfDays)).toEqual(['ok', 'warn', 'warn', 'late']);
  });

  it('chỉ tính hóa đơn còn nợ và có hạn nợ', () => {
    expect(overdueDaysOf(doc('2026-12-08', 100), '2026-12-18')).toBe(10);
    expect(overdueDaysOf(doc('2026-12-28', 100), '2026-12-18')).toBe(0);
    expect(overdueDaysOf(doc(null, 100), '2026-12-18')).toBe(0);
    expect(overdueDaysOf(doc('2026-01-01', 0), '2026-12-18')).toBe(0);
  });

  it('lấy hóa đơn quá hạn lâu nhất làm mức của đối tượng, số quá hạn không vượt số còn nợ', () => {
    const info = debtLevelOf(row(150, [doc('2026-12-08', 100), doc('2026-10-01', 80), doc('2027-01-01', 50)]), '2026-12-18');
    expect(info).toEqual({ level: 'late', maxDays: 78, overdueAmount: 150 });
    expect(debtLevelOf(row(100, [doc('2026-12-08', 100)]), '2026-12-18').level).toBe('warn');
    expect(debtLevelOf(row(100, [doc('2026-12-30', 100), doc(null, 5)]), '2026-12-18').level).toBe('ok');
  });

  it('đối tượng đã thu trước đủ thì không còn nợ ròng nên là xanh', () => {
    expect(debtLevelOf(row(0, [doc('2026-01-01', 100)]), '2026-12-18')).toEqual({ level: 'ok', maxDays: 0, overdueAmount: 0 });
  });
});
