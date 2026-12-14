import { BANK_PAY_LABEL, BANK_PAY_METHODS, CASH_METHOD_LABEL, type BankPayMethod, type CashMethod } from '@foodland/shared';
import { Input, Radio, Select } from '@/shared/ui';

/** Phương thức của hộp trả tiền: tiền mặt hoặc một trong ba cách chi tiền gửi. */
type PayMode = 'cash' | BankPayMethod;

/**
 * Dòng đầu hộp thu, trả tiền (ảnh MISA 07/12/2026). Thu tiền khách hàng: ô chọn Tiền mặt / Tiền gửi, Loại tiền, Tỷ giá.
 * Trả tiền nhà cung cấp: ô chọn Phương thức thanh toán (tiền mặt, ủy nhiệm chi, séc chuyển khoản, séc tiền mặt) và Loại tiền.
 */
export function SettleHead({
  pay = false,
  method,
  bankPayMethod,
  onChange,
}: {
  pay?: boolean;
  method: CashMethod;
  bankPayMethod: BankPayMethod | null;
  onChange: (method: CashMethod, bankPayMethod: BankPayMethod | null) => void;
}) {
  const mode: PayMode = method === 'cash' ? 'cash' : (bankPayMethod ?? 'transfer');
  return (
    <div className="settle-head">
      <label>Phương thức thanh toán</label>
      {pay ? (
        <Select
          style={{ width: 200 }}
          value={mode}
          onChange={(next: PayMode) => (next === 'cash' ? onChange('cash', null) : onChange('bank', next))}
          options={[{ value: 'cash', label: CASH_METHOD_LABEL.cash }, ...BANK_PAY_METHODS.map((m) => ({ value: m, label: BANK_PAY_LABEL[m] }))]}
        />
      ) : (
        <Radio.Group
          value={method}
          onChange={(event) => onChange(event.target.value as CashMethod, null)}
          options={[
            { value: 'cash', label: CASH_METHOD_LABEL.cash },
            { value: 'bank', label: CASH_METHOD_LABEL.bank },
          ]}
        />
      )}
      <label>Loại tiền</label>
      <Select style={{ width: 90 }} value="VND" options={[{ value: 'VND', label: 'VND' }]} />
      {!pay && (
        <>
          <label>Tỷ giá</label>
          <Input disabled value="1" style={{ width: 90 }} />
        </>
      )}
    </div>
  );
}
