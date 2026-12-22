import type { ColDef } from 'ag-grid-community';
import type { Authored } from '@foodland/shared';
import { fmtDateTime } from '@/shared/lib/format';

const cache = new WeakMap<object, ColDef<never>[]>();

/** Thêm hai cột "Người lập" và "Lập lúc" vào cuối cột của danh sách chứng từ. Trả về cùng một mảng cho cùng đầu vào để lưới không dựng lại. */
export function withCreator<T extends Authored>(columns: ColDef<T>[]): ColDef<T>[] {
  const known = cache.get(columns);
  if (known) return known as unknown as ColDef<T>[];
  const next: ColDef<T>[] = [
    ...columns,
    { colId: 'createdByName', headerName: 'Người lập', width: 160, valueGetter: (p) => p.data?.createdByName ?? '' },
    { colId: 'createdAt', headerName: 'Lập lúc', width: 150, filter: false, valueGetter: (p) => p.data?.createdAt ?? '', valueFormatter: (p) => fmtDateTime(p.value as string) },
  ];
  cache.set(columns, next as unknown as ColDef<never>[]);
  return next;
}
