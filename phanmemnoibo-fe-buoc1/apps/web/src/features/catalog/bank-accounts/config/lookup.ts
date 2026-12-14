import type { CompanyBankAccount } from '@foodland/shared';
import type { LookupColumn } from '@/shared/ui';

/** Bảng chọn "Nộp vào TK": Số tài khoản, Tên ngân hàng, Chi nhánh (ảnh MISA). */
export const bankAccountLookupColumns: LookupColumn<CompanyBankAccount>[] = [
  { title: 'Số tài khoản', width: 170, render: (a) => a.accountNumber },
  { title: 'Tên ngân hàng', width: 230, render: (a) => a.bankName },
  { title: 'Chi nhánh', width: 170, render: (a) => a.branch },
];
