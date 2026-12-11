import type { ColDef } from 'ag-grid-community';
import type { CustomerStat } from '@foodland/shared';
import { customerColumns } from '@/features/analytics/sales-stats';

/** Tab "Tăng giảm doanh thu": cùng cột với danh sách khách, xếp theo mức tăng giảm. */
export const customerChangeColumns: ColDef<CustomerStat>[] = customerColumns.map((column) =>
  column.colId === 'change' ? { ...column, sort: 'desc' as const } : column,
);
