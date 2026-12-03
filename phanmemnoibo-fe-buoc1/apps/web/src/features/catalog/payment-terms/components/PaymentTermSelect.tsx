import { PAYMENT_TERMS, type PaymentTerm } from '@foodland/shared';
import { LookupSelect, type LookupColumn } from '@/shared/ui';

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

export function PaymentTermSelect({ onChange, onPicked, ...props }: PaymentTermSelectProps) {
  return (
    <LookupSelect
      {...props}
      rows={PAYMENT_TERMS}
      columns={columns}
      getValue={getValue}
      getLabel={getLabel}
      onChange={(code) => {
        onChange?.(code);
        onPicked?.(PAYMENT_TERMS.find((t) => t.code === code));
      }}
    />
  );
}
