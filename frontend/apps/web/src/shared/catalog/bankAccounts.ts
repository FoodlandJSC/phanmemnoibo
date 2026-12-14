import type { ColDef } from 'ag-grid-community';
import { uid, type BankAccount } from '@foodland/shared';

/** Lưới "Tài khoản ngân hàng" trên form đối tượng, nhân viên. */
export const bankAccountColumns: ColDef<BankAccount>[] = [
  { field: 'accountNumber', headerName: 'Số tài khoản', width: 150 },
  { field: 'bankName', headerName: 'Tên ngân hàng', flex: 1, minWidth: 160 },
  { field: 'branch', headerName: 'Chi nhánh', width: 150 },
  { field: 'province', headerName: 'Tỉnh/TP của ngân hàng', width: 170 },
];

export const createBankAccount = (): BankAccount => ({
  id: uid(),
  accountNumber: '',
  bankName: '',
  branch: '',
  province: '',
});
