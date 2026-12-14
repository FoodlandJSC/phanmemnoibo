/** Số tiếp theo dạng tiền tố + chữ số, không nhỏ hơn `start` + 1. */
export function nextNumber(prefix: string, digits: number, start: number, used: string[]): string {
  let max = start;
  const pattern = new RegExp(`^${prefix}(\\d+)$`);
  for (const value of used) {
    const match = pattern.exec(value);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}${String(max + 1).padStart(digits, '0')}`;
}
