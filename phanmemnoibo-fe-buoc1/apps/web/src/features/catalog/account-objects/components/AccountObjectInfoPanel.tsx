import type { AccountObject } from '@foodland/shared';

/** Khung "Thông tin chung" dưới danh sách, theo ảnh MISA. */
export function AccountObjectInfoPanel({ object }: { object?: AccountObject }) {
  const banks = object?.bankAccounts ?? [];
  const rows: [string, string][] = [
    ['Mã', object?.code ?? ''],
    ['Tên', object?.name ?? ''],
    ['Địa chỉ', object?.address ?? ''],
    ['Mã số thuế', object?.taxCode ?? ''],
    ['Điện thoại', object?.phone ?? ''],
    ['Fax', object?.fax ?? ''],
    ['Email', object?.email ?? ''],
    ['Website', object?.website ?? ''],
    ['TK Ngân hàng', banks.map((b) => b.accountNumber).join('; ')],
    ['Tên ngân hàng', banks.map((b) => b.bankName).join('; ')],
    ['Người liên hệ', object?.contactName ?? ''],
  ];

  return (
    <dl className="info-panel">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
