import { useMemo } from 'react';
import type { PaymentTerm } from '@foodland/shared';
import { LookupSelect, type LookupColumn } from '@/shared/ui';
import { paymentTermHooks } from '../hooks/paymentTermHooks';

const columns: LookupColumn<PaymentTerm>[] = [
  { title: 'Mã điều khoản', width: 110, render: (t) => t.code },
  { title: 'Tên điều khoản thanh toán', width: 220, render: (t) => t.name },
];

const getValue = (t: PaymentTerm) => t.code;
const getLabel = (t: PaymentTerm) => t.name;

interface PaymentTermSelectProps {
  value?: string | null;
  onChange?: (value: string | null) => void;
  /** Gọi kèm khi đổi điều khoản, để tự điền số ngày được nợ. */
  onPicked?: (term: PaymentTerm | undefined) => void;
  disabled?: boolean;
  onAdd?: () => void;
}

/** Ô chọn điều khoản thanh toán lấy từ danh mục; điều khoản ngừng theo dõi không còn trong danh sách. */
export function PaymentTermSelect({ onChange, onPicked, ...props }: PaymentTermSelectProps) {
  const terms = paymentTermHooks.useList();
  const rows = useMemo(() => (terms.data ?? []).filter((t) => t.isActive || t.code === props.value), [terms.data, props.value]);
  return (
    <LookupSelect
      {...props}
      rows={rows}
      columns={columns}
      getValue={getValue}
      getLabel={getLabel}
      onChange={(code) => {
        onChange?.(code);
        onPicked?.(rows.find((t) => t.code === code));
      }}
    />
  );
}
