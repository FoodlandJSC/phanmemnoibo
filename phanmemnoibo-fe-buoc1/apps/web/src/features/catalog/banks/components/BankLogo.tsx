import type { Bank } from '@foodland/shared';

/** Logo ngân hàng; chưa chọn ảnh thì hiện tên viết tắt. */
export function BankLogo({ bank, large }: { bank?: Pick<Bank, 'logo' | 'shortName'>; large?: boolean }) {
  if (!bank) return null;
  return bank.logo ? (
    <img src={bank.logo} alt={bank.shortName} className={large ? 'bank-logo bank-logo-large' : 'bank-logo'} />
  ) : (
    <span className="bank-logo-text">{bank.shortName}</span>
  );
}
