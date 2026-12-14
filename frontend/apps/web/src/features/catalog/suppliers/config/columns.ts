import type { ColDef } from 'ag-grid-community';
import type { AccountObject } from '@foodland/shared';
import type { AccountObjectColumnContext, AccountObjectRow } from '@/features/catalog/account-objects';
import { inactiveColumn } from '@/shared/grid';
import type { LookupColumn } from '@/shared/ui';

/** Cột danh sách Nhà cung cấp, theo ảnh MISA. */
export function buildSupplierColumns({
  formatGroups,
  onToggleActive,
}: AccountObjectColumnContext): ColDef<AccountObjectRow>[] {
  return [
    { field: 'code', headerName: 'Mã nhà cung cấp', width: 160, valueFormatter: (p) => p.data?.totalLabel ?? p.value },
    { field: 'name', headerName: 'Tên nhà cung cấp', width: 280 },
    { field: 'address', headerName: 'Địa chỉ', flex: 1, minWidth: 220 },
    {
      colId: 'groups',
      headerName: 'Nhóm KH, NCC',
      width: 180,
      valueGetter: (p) => formatGroups(p.data?.groupCodes ?? []),
    },
    { field: 'taxCode', headerName: 'Mã số thuế', width: 130 },
    { field: 'phone', headerName: 'Điện thoại', width: 140 },
    inactiveColumn<AccountObjectRow>(onToggleActive),
  ];
}

/** Cột của ô chọn nhà cung cấp trên chứng từ. */
export const supplierLookupColumns: LookupColumn<AccountObject>[] = [
  { title: 'Mã NCC', width: 90, render: (s) => s.code },
  { title: 'Tên NCC', width: 260, render: (s) => s.name },
  { title: 'Địa chỉ', width: 160, render: (s) => s.address },
  { title: 'Mã số thuế', width: 110, render: (s) => s.taxCode },
  { title: 'Điện thoại', width: 110, render: (s) => s.phone },
];
