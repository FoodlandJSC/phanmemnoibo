import type { ReactNode } from 'react';
import type { Dayjs } from 'dayjs';
import { Button, DatePicker, Select } from 'antd';
import { PERIOD_OPTIONS, getPeriodRange, type PeriodKey } from '../lib/period';

export interface PeriodValue {
  period: PeriodKey;
  from: Dayjs;
  to: Dayjs;
}

interface PeriodFilterBarProps {
  value: PeriodValue;
  onChange: (next: PeriodValue) => void;
  onFetch: () => void;
  loading?: boolean;
  /** Bộ lọc thêm của từng trang (Trạng thái, Loại...). */
  children?: ReactNode;
}

/** Thanh lọc "Kỳ / Từ / Đến / ... / Lấy dữ liệu" dùng chung cho các trang danh sách chứng từ. */
export function PeriodFilterBar({
  value,
  onChange,
  onFetch,
  loading,
  children,
}: PeriodFilterBarProps) {
  const handlePeriodChange = (period: PeriodKey) => {
    if (period === 'custom') {
      onChange({ ...value, period });
      return;
    }
    const [from, to] = getPeriodRange(period);
    onChange({ period, from, to });
  };

  return (
    <div className="filter-bar">
      <label>Kỳ</label>
      <Select
        size="small"
        style={{ width: 190 }}
        value={value.period}
        options={PERIOD_OPTIONS}
        onChange={handlePeriodChange}
      />
      <label>Từ</label>
      <DatePicker
        size="small"
        allowClear={false}
        format="DD/MM/YYYY"
        value={value.from}
        onChange={(date) => date && onChange({ ...value, period: 'custom', from: date.startOf('day') })}
      />
      <label>Đến</label>
      <DatePicker
        size="small"
        allowClear={false}
        format="DD/MM/YYYY"
        value={value.to}
        onChange={(date) => date && onChange({ ...value, period: 'custom', to: date.endOf('day') })}
      />
      {children}
      <Button type="primary" size="small" loading={loading} onClick={onFetch}>
        Lấy dữ liệu
      </Button>
    </div>
  );
}
