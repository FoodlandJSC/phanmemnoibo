import { comparisonRange, type CompareMode, type DashboardParams, type DashboardMonth, type FunctionKey, type SalesAnalyticsParams } from '@foodland/shared';
import { full } from '@/shared/charts/ec';

/** Thông tin dùng chung của mọi tab: kỳ đang xem, kỳ so sánh và quyền xem của người dùng. */
export interface FinanceCtx {
  params: SalesAnalyticsParams;
  dash: DashboardParams;
  prevDash: DashboardParams;
  compare: CompareMode;
  /** Số ngày của kỳ đang xem (để tính số ngày thu nợ, số ngày tồn). */
  days: number;
  can: (fn: FunctionKey) => boolean;
  canProfit: boolean;
}

export function buildCtx(params: SalesAnalyticsParams, can: (fn: FunctionKey) => boolean, canProfit: boolean): FinanceCtx {
  const [prevFrom, prevTo] = comparisonRange(params.from, params.to, params.compare);
  const days = Math.round((Date.parse(params.to) - Date.parse(params.from)) / 86_400_000) + 1;
  return {
    params,
    dash: { from: params.from, to: params.to },
    prevDash: { from: prevFrom, to: prevTo },
    compare: params.compare ?? 'previous',
    days,
    can,
    canProfit,
  };
}

export const money = (value: number) => `${full(value)} đ`;
export const pct = (ratio: number | null, digits = 1) => (ratio === null || !Number.isFinite(ratio) ? '—' : `${(ratio * 100).toLocaleString('vi-VN', { maximumFractionDigits: digits })}%`);

/** Nhãn tháng: "T10" khi chỉ trong một năm, "10/26" khi qua nhiều năm. */
export function monthLabels(months: Pick<DashboardMonth, 'key'>[]): string[] {
  const years = new Set(months.map((m) => m.key.slice(0, 4)));
  return months.map((m) => (years.size > 1 ? `${m.key.slice(5)}/${m.key.slice(2, 4)}` : `T${Number(m.key.slice(5))}`));
}
export const monthTitle = (key: string) => `Tháng ${Number(key.slice(5))}/${key.slice(0, 4)}`;

export const sumOf = <T,>(list: T[], of: (item: T) => number) => list.reduce((total, item) => total + of(item), 0);

/** Thay đổi so với kỳ so sánh cho ô số: ▲ ▼ kèm phần trăm; `upIsGood` null nghĩa là tăng hay giảm đều không phải tốt xấu. */
export function deltaTile(current: number, previous: number, upIsGood: boolean | null = true): { text: string; good: boolean | null } | null {
  if (previous === 0) return current === 0 ? null : { text: 'Chưa có kỳ trước', good: null };
  const ratio = (current - previous) / Math.abs(previous);
  if (Math.abs(ratio) < 0.0005) return { text: '= kỳ trước', good: null };
  const text = `${ratio > 0 ? '▲' : '▼'} ${Math.abs(ratio * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
  return { text, good: upIsGood === null ? null : ratio > 0 === upIsGood };
}

/** Thay đổi của một tỷ lệ, tính bằng điểm phần trăm. */
export function deltaPoints(current: number | null, previous: number | null): { text: string; good: boolean | null } | null {
  if (current === null || previous === null) return null;
  const points = (current - previous) * 100;
  if (Math.abs(points) < 0.05) return { text: '= kỳ trước', good: null };
  return { text: `${points > 0 ? '▲' : '▼'} ${Math.abs(points).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} điểm`, good: points > 0 };
}

const AXIS_TIP_STYLE = { color: '#5b6e63' };
export { AXIS_TIP_STYLE };
