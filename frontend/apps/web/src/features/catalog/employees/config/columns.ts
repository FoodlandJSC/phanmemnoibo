import type { ColDef } from 'ag-grid-community';
import { GENDER_LABELS, type AccountObject } from '@foodland/shared';
import { inactiveColumn } from '@/shared/grid';
import { fmtDate } from '@/shared/lib/format';

/** Dòng của lưới danh sách; dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type EmployeeRow = AccountObject & { totalLabel?: string };

const dateColumn: Partial<ColDef<EmployeeRow>> = {
  cellDataType: 'dateString',
  valueFormatter: (p) => fmtDate(p.value as string | null),
  width: 160,
  cellStyle: { textAlign: 'center' },
  headerClass: 'header-center',
};

const PERSONAL_FIELDS: string[] = ['birthDate', 'idCardNo', 'idIssueDate'];

/**
 * Cột danh sách Nhân viên, theo ảnh MISA.
 * Ảnh đã cuộn ngang; người dùng cho biết có cột Mã số thuế và giữ cả Giới tính (03/12/2026).
 */
export function buildEmployeeColumns({
  departmentName,
  onToggleActive,
  viewPersonal,
}: {
  viewPersonal: boolean;
  departmentName: (code: string) => string;
  onToggleActive: (employee: AccountObject) => void;
}): ColDef<EmployeeRow>[] {
  const columns: ColDef<EmployeeRow>[] = [
    { field: 'code', headerName: 'Mã nhân viên', width: 130, pinned: 'left', valueFormatter: (p) => p.data?.totalLabel ?? p.value },
    { field: 'name', headerName: 'Tên nhân viên', width: 200, pinned: 'left' },
    { field: 'taxCode', headerName: 'Mã số thuế', width: 130 },
    { colId: 'gender', headerName: 'Giới tính', width: 100, valueGetter: (p) => (p.data?.gender ? GENDER_LABELS[p.data.gender] : '') },
    { field: 'birthDate', headerName: 'Ngày sinh', ...dateColumn },
    { field: 'idCardNo', headerName: 'Số CMND', width: 140 },
    { field: 'idIssueDate', headerName: 'Ngày cấp', ...dateColumn },
    { field: 'jobTitle', headerName: 'Chức danh', width: 140 },
    { field: 'departmentCode', headerName: 'Mã đơn vị', width: 110 },
    { colId: 'department', headerName: 'Tên đơn vị', width: 220, valueGetter: (p) => departmentName(p.data?.departmentCode ?? '') },
    {
      colId: 'bankAccount',
      headerName: 'Số tài khoản',
      width: 140,
      valueGetter: (p) => p.data?.bankAccounts?.map((b) => b.accountNumber).join('; ') ?? '',
    },
    {
      colId: 'bankName',
      headerName: 'Tên ngân hàng',
      width: 170,
      valueGetter: (p) => p.data?.bankAccounts?.map((b) => b.bankName).join('; ') ?? '',
    },
    { field: 'address', headerName: 'Địa chỉ', width: 240 },
    { field: 'phone', headerName: 'ĐT di động', width: 130 },
    { field: 'landline', headerName: 'ĐT cố định', width: 130 },
    { field: 'email', headerName: 'Email', width: 180 },
    inactiveColumn<EmployeeRow>(onToggleActive),
  ];
  // Không có quyền thì bỏ cột, kể cả khi xuất file.
  return viewPersonal ? columns : columns.filter((column) => !PERSONAL_FIELDS.includes(column.field ?? ''));
}
