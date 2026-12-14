import { useMemo, type ReactNode } from 'react';
import { PlusOutlined } from '@ant-design/icons';
import { Button, Select, Space } from 'antd';
import { toSlug } from '../lib/slug';

export interface LookupColumn<T> {
  title: string;
  width: number;
  render: (row: T) => string;
}

interface LookupSelectProps<T> {
  rows: T[];
  columns: LookupColumn<T>[];
  getValue: (row: T) => string;
  /** Chữ hiện trong ô sau khi chọn. */
  getLabel: (row: T) => string;
  /** Form.Item truyền vào để nhãn trỏ đúng ô. */
  id?: string;
  value?: string | null;
  onChange?: (value: string | null) => void;
  /** Có nút "+" (thêm nhanh) cạnh ô chọn như MISA. */
  onAdd?: () => void;
  placeholder?: string;
  loading?: boolean;
  disabled?: boolean;
}

interface LookupOption {
  value: string;
  label: string;
  search: string;
  cells: ReactNode;
}

/** Ô chọn có danh sách nhiều cột, tìm không phân biệt dấu trên mọi cột. */
export function LookupSelect<T>({
  rows,
  columns,
  getValue,
  getLabel,
  id,
  value,
  onChange,
  onAdd,
  placeholder,
  loading,
  disabled,
}: LookupSelectProps<T>) {
  const width = columns.reduce((sum, c) => sum + c.width, 24);

  const options = useMemo<LookupOption[]>(
    () =>
      rows.map((row) => ({
        value: getValue(row),
        label: getLabel(row),
        search: toSlug(columns.map((c) => c.render(row)).join(' ')),
        cells: (
          <div className="lookup-row">
            {columns.map((c) => (
              <span key={c.title} style={{ width: c.width }} title={c.render(row)}>
                {c.render(row)}
              </span>
            ))}
          </div>
        ),
      })),
    [rows, columns, getValue, getLabel],
  );

  return (
    <Space.Compact block>
      <Select<string, LookupOption>
        id={id}
        showSearch
        allowClear
        style={{ width: '100%', minWidth: 0 }}
        value={value ?? undefined}
        onChange={(next) => onChange?.(next ?? null)}
        options={options}
        optionRender={(option) => option.data.cells}
        filterOption={(input, option) => (option?.search ?? '').includes(toSlug(input))}
        popupMatchSelectWidth={width}
        placeholder={placeholder}
        loading={loading}
        disabled={disabled}
        popupRender={(menu) => (
          <>
            <div className="lookup-row lookup-head">
              {columns.map((c) => (
                <span key={c.title} style={{ width: c.width }}>
                  {c.title}
                </span>
              ))}
            </div>
            {menu}
          </>
        )}
      />
      {onAdd && <Button icon={<PlusOutlined />} title="Thêm nhanh" onClick={onAdd} disabled={disabled} />}
    </Space.Compact>
  );
}
