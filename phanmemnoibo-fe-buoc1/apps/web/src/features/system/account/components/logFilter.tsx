import { useState, type ReactNode } from 'react';
import { ArrowLeftOutlined, SearchOutlined } from '@ant-design/icons';
import type { LogQuery } from '@foodland/shared';
import type { Dayjs } from 'dayjs';
import { DISPLAY_DATE, ISO_DATE } from '@/shared/lib/format';
import { DatePicker, Input } from '@/shared/ui';

export const PAGE_SIZE = 10;

export const firstPage = (pageSize: number): LogQuery => ({ search: '', from: null, to: null, page: 1, pageSize });

export const pagination = (query: LogQuery, total: number, onPage: (page: number) => void) => ({
  current: query.page,
  pageSize: query.pageSize,
  total,
  showSizeChanger: false,
  showTotal: (count: number, [from, to]: [number, number]) => `Hiển thị ${from} - ${to} trên ${count} kết quả`,
  onChange: onPage,
});

/** Trạng thái tìm, lọc ngày, trang của một danh sách đầy đủ. Đổi bộ lọc thì về trang 1. */
export function useLogQuery(onFilter?: () => void) {
  const [query, setQuery] = useState(() => firstPage(PAGE_SIZE));
  return {
    query,
    setPage: (page: number) => setQuery((q) => ({ ...q, page })),
    setFilter: (filter: Partial<Pick<LogQuery, 'search' | 'from' | 'to'>>) => {
      setQuery((q) => ({ ...q, ...filter, page: 1 }));
      onFilter?.();
    },
  };
}

interface Props {
  title: string;
  placeholder: string;
  onBack: () => void;
  onFilter: ReturnType<typeof useLogQuery>['setFilter'];
  actions?: ReactNode;
}

export function HistoryHeader({ title, placeholder, onBack, onFilter, actions }: Props) {
  const changeRange = (range: [Dayjs | null, Dayjs | null] | null) =>
    onFilter({ from: range?.[0]?.format(ISO_DATE) ?? null, to: range?.[1]?.format(ISO_DATE) ?? null });

  return (
    <>
      <button type="button" className="account-back" onClick={onBack}>
        <ArrowLeftOutlined /> {title}
      </button>
      <div className="log-filter">
        <Input allowClear prefix={<SearchOutlined />} placeholder={placeholder} onChange={(e) => onFilter({ search: e.target.value })} />
        <DatePicker.RangePicker format={DISPLAY_DATE} placeholder={['Từ ngày', 'Đến ngày']} onChange={changeRange} />
        {actions}
      </div>
    </>
  );
}
