import dayjs, { type Dayjs } from 'dayjs';

export type PeriodKey =
  | 'today'
  | 'thisWeek'
  | 'monthToDate'
  | 'thisMonth'
  | 'thisQuarter'
  | 'yearToDate'
  | 'thisYear'
  | 'custom';

export const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: 'today', label: 'Hôm nay' },
  { value: 'thisWeek', label: 'Tuần này' },
  { value: 'monthToDate', label: 'Đầu tháng đến hiện tại' },
  { value: 'thisMonth', label: 'Tháng này' },
  { value: 'thisQuarter', label: 'Quý này' },
  { value: 'yearToDate', label: 'Đầu năm đến hiện tại' },
  { value: 'thisYear', label: 'Năm nay' },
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
    default:
      return [today.startOf('month'), today.endOf('day')];
  }
}
