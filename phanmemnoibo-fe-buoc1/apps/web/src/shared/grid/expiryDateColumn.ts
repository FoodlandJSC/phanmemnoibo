import type { ColDef } from 'ag-grid-community';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';

/** Cột "Hạn sử dụng": lưu chuỗi yyyy-mm-dd, ô sửa là ô chọn ngày, để trống được. */
export function expiryDateColumn<T extends { expiryDate: string | null }>(editable: boolean): ColDef<T> {
  return {
    field: 'expiryDate' as ColDef<T>['field'],
    headerName: 'Hạn sử dụng',
    width: 140,
    editable,
    cellEditor: 'agDateStringCellEditor',
    valueFormatter: (p) => fmtDate(p.value as string | null),
    valueSetter: (p) => {
      const value = p.newValue ? dayjs(p.newValue as string).format(ISO_DATE) : null;
      if (value === p.data.expiryDate) return false;
      p.data.expiryDate = value;
      return true;
    },
  };
}
