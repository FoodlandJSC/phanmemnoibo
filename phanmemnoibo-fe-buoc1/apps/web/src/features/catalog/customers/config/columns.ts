import type { ColDef } from 'ag-grid-community';
import type { AccountObjectColumnContext, AccountObjectRow } from '@/features/catalog/account-objects';
import { inactiveColumn } from '@/shared/grid';

/**
 * Cột danh sách Khách hàng, theo thứ tự trong ảnh MISA.
 * [GIẢ ĐỊNH] Tiêu đề "Chức danh", "Người liên hệ" bị cắt chữ trong ảnh.
 */
export function buildCustomerColumns({
  formatGroups,
  onToggleActive,
}: AccountObjectColumnContext): ColDef<AccountObjectRow>[] {
  return [
    { field: 'contactTitle', headerName: 'Chức danh', width: 110 },
    inactiveColumn<AccountObjectRow>(onToggleActive),
    { field: 'code', headerName: 'Mã khách hàng', width: 140, valueFormatter: (p) => p.data?.totalLabel ?? p.value },
    { field: 'contactName', headerName: 'Người liên hệ', width: 130 },
    { field: 'name', headerName: 'Tên khách hàng', width: 260 },
    { field: 'address', headerName: 'Địa chỉ', flex: 1, minWidth: 240 },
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
