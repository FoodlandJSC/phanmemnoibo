import type { ColDef } from 'ag-grid-community';
import type { AccountObject } from '@foodland/shared';
import type { AccountObjectColumnContext, AccountObjectRow } from '@/features/catalog/account-objects';
import { inactiveColumn } from '@/shared/grid';
import type { LookupColumn } from '@/shared/ui';

/**
 * Cột danh sách Khách hàng, theo thứ tự trong ảnh MISA.
 * [GIẢ ĐỊNH] Tiêu đề "Chức danh", "Người liên hệ" bị cắt chữ trong ảnh.
 */
export function buildCustomerColumns({
  formatGroups,
  onToggleActive,
  employeeName,
}: AccountObjectColumnContext): ColDef<AccountObjectRow>[] {
  return [
    { field: 'contactTitle', headerName: 'Chức danh', width: 110 },
    inactiveColumn<AccountObjectRow>(onToggleActive),
    { field: 'code', headerName: 'Mã khách hàng', width: 140, valueFormatter: (p) => p.data?.totalLabel ?? p.value },
    { field: 'contactName', headerName: 'Người liên hệ', width: 130 },
    { field: 'name', headerName: 'Tên khách hàng', width: 260 },
    { field: 'address', headerName: 'Địa chỉ', flex: 1, minWidth: 240 },
    { field: 'province', headerName: 'Tỉnh/TP', width: 130 },
    { field: 'region', headerName: 'Vùng miền', width: 120 },
    {
      colId: 'salesPerson',
      headerName: 'NV bán hàng',
      headerTooltip: 'Nhân viên đang chăm khách này. Mỗi khách chỉ có một nhân viên; tổ bán chỉ thấy khách của mình.',
      width: 190,
      valueGetter: (p) => (p.data?.totalLabel ? '' : employeeName(p.data?.salesPersonId ?? null)),
    },
    {
      colId: 'groups',
      headerName: 'Nhóm KH, NCC',
      width: 160,
      valueGetter: (p) => formatGroups(p.data?.groupCodes ?? []),
    },
    { field: 'taxCode', headerName: 'Mã số thuế', width: 130 },
    { field: 'phone', headerName: 'Điện thoại', width: 150 },
  ];
}

/** Cột ô chọn khách hàng trên chứng từ, theo ảnh MISA. */
export const customerLookupColumns: LookupColumn<AccountObject>[] = [
  { title: 'Mã khách hàng', width: 130, render: (c) => c.code },
  { title: 'Tên khách hàng', width: 250, render: (c) => c.name },
  { title: 'Địa chỉ', width: 220, render: (c) => c.address },
  { title: 'Mã số thuế', width: 110, render: (c) => c.taxCode },
  { title: 'Điện thoại', width: 120, render: (c) => c.phone },
];
