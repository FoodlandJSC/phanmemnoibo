import { useMemo } from 'react';
import type { Account } from '@foodland/shared';
import { LookupSelect, Select, type LookupColumn } from '@/shared/ui';
import { useAccounts } from '../hooks/useAccounts';

const columns: LookupColumn<Account>[] = [
  { title: 'Số tài khoản', width: 120, render: (a) => a.code },
  { title: 'Tên tài khoản', width: 320, render: (a) => a.name },
];
const getCode = (a: Account) => a.code;

interface AccountSelectProps {
  id?: string;
  /** Số tài khoản (các danh mục lưu thẳng số). */
  value?: string | null;
  onChange?: (value: string | null) => void;
  disabled?: boolean;
  /** Chỉ cho chọn trong các tài khoản này. Phải là hàm khai báo ngoài component. */
  filter?: (account: Account) => boolean;
}

/** Ô chọn tài khoản nhiều cột (Số tài khoản, Tên tài khoản) như MISA; tài khoản ngừng theo dõi không còn trong danh sách. */
export function AccountSelect({ id, value, onChange, disabled, filter }: AccountSelectProps) {
  const accounts = useAccounts();
  const rows = useMemo(() => (accounts.data ?? []).filter((a) => (a.isActive && (!filter || filter(a))) || a.code === value), [accounts.data, value, filter]);
  return <LookupSelect id={id} rows={rows} columns={columns} getValue={getCode} getLabel={getCode} value={value} onChange={onChange} disabled={disabled} loading={accounts.isLoading} />;
}

interface AccountMultiSelectProps {
  value?: string[];
  onChange?: (value: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
}

/** Chọn nhiều tài khoản (cột "Lọc tài khoản" của Tài khoản ngầm định); gõ số hoặc tên để tìm. */
export function AccountMultiSelect({ value, onChange, disabled, placeholder }: AccountMultiSelectProps) {
  const accounts = useAccounts();
  const options = useMemo(
    () => (accounts.data ?? []).map((a) => ({ value: a.code, label: `${a.code} - ${a.name}`, short: a.code })),
    [accounts.data],
  );
  // Số tài khoản có trong dữ liệu cũ mà chưa có trong danh mục vẫn hiện được.
  const extra = (value ?? []).filter((code) => !options.some((o) => o.value === code)).map((code) => ({ value: code, label: code, short: code }));
  return (
    <Select
      mode="multiple"
      allowClear
      showSearch
      optionFilterProp="label"
      maxTagCount="responsive"
      value={value}
      onChange={onChange}
      disabled={disabled}
      placeholder={placeholder}
      options={[...options, ...extra]}
      optionLabelProp="short"
    />
  );
}
