import dayjs, { type Dayjs } from 'dayjs';

export type PeriodKey =
  | 'today'
  | 'thisWeek'
  | 'monthToDate'
  | 'thisMonth'
  | 'thisQuarter'
  | 'yearToDate'
  | 'thisYear'
  | 'all'
  | 'custom';

export const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: 'today', label: 'Hôm nay' },
  { value: 'thisWeek', label: 'Tuần này' },
  { value: 'monthToDate', label: 'Đầu tháng đến hiện tại' },
  { value: 'thisMonth', label: 'Tháng này' },
  { value: 'thisQuarter', label: 'Quý này' },
  { value: 'yearToDate', label: 'Đầu năm đến hiện tại' },
  { value: 'thisYear', label: 'Năm nay' },
  { value: 'all', label: 'Tất cả' },
  { value: 'custom', label: 'Tùy chọn' },
];

/** Khoảng ngày [từ, đến] ứng với một kỳ. */
export function getPeriodRange(key: PeriodKey, today: Dayjs = dayjs()): [Dayjs, Dayjs] {
  switch (key) {
    case 'today':
      return [today.startOf('day'), today.endOf('day')];
    case 'thisWeek':
      return [today.startOf('week'), today.endOf('week')];
    case 'monthToDate':
      return [today.startOf('month'), today.endOf('day')];
    case 'thisMonth':
      return [today.startOf('month'), today.endOf('month')];
    case 'thisQuarter': {
      const start = today.startOf('month').month(Math.floor(today.month() / 3) * 3);
      return [start, start.add(2, 'month').endOf('month')];
    }
    case 'yearToDate':
      return [today.startOf('year'), today.endOf('day')];
    case 'thisYear':
      return [today.startOf('year'), today.endOf('year')];
    case 'all':
      return [dayjs('2000-01-01'), today.endOf('year')];
    default:
      return [today.startOf('month'), today.endOf('day')];
  }
}

/** Tên một kỳ: tròn tháng, quý, năm thì gọi tên ("Tháng 12 năm 2026"), không thì "Từ ngày … đến ngày …". */
export function periodLabel(from: string, to: string): string {
  const start = dayjs(from);
  const end = dayjs(to);
  const whole = start.date() === 1 && end.isSame(end.endOf('month'), 'day') && start.year() === end.year();
  if (whole) {
    const months = end.month() - start.month() + 1;
    if (months === 1) return `Tháng ${start.month() + 1} năm ${start.year()}`;
    if (months === 3 && start.month() % 3 === 0) return `Quý ${start.month() / 3 + 1} năm ${start.year()}`;
    if (months === 12) return `Năm ${start.year()}`;
  }
  return `Từ ngày ${start.format('DD/MM/YYYY')} đến ngày ${end.format('DD/MM/YYYY')}`;
}
