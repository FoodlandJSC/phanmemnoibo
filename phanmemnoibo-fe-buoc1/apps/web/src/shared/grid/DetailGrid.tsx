import { useCallback, useMemo, useRef, useState } from 'react';
import type { ColDef, GetRowIdParams, ModelUpdatedEvent } from 'ag-grid-community';
import { DataGrid, type DataGridProps } from './DataGrid';

type TotalRow = { totalLabel?: string };

interface DetailGridProps<T> extends Omit<DataGridProps<T>, 'rowData' | 'columnDefs' | 'pinnedBottomRowData' | 'getRowId'> {
  rows: T[];
  columns: ColDef<T>[];
  /** Cột hiện "Số dòng = n" ở dòng tổng; chọn cột chữ, không dùng cột có cellRenderer. */
  labelField: keyof T & string;
  /** Cột cộng tổng. Không cộng những cột lẫn đơn vị tính hoặc không có nghĩa khi cộng. */
  sumFields?: (keyof T & string)[];
  /** Cột đơn giá hiện bình quân gia quyền theo cột `weight` (thường là số lượng) thay vì cộng. */
  averages?: { field: keyof T & string; weight: keyof T & string }[];
  getRowId?: (row: T) => string;
}

const NO_SUMS: string[] = [];
const NO_AVERAGES: never[] = [];

/**
 * Lưới chi tiết nằm dưới trang danh sách, có dòng tổng ghim ở đáy như lưới trên: số dòng đang hiển thị
 * và tổng các cột chọn. Các cột còn lại của dòng tổng để trống.
 */
export function DetailGrid<T>({ rows, columns, labelField, sumFields = NO_SUMS as (keyof T & string)[], averages = NO_AVERAGES, getRowId, ...rest }: DetailGridProps<T>) {
  const sumsRef = useRef(sumFields);
  sumsRef.current = sumFields;
  const averagesRef = useRef<{ field: string; weight: string }[]>(averages);
  averagesRef.current = averages;
  const [stats, setStats] = useState<{ count: number; sums: Record<string, number> }>({ count: 0, sums: {} });

  const onModelUpdated = useCallback((event: ModelUpdatedEvent<T>) => {
    const sums: Record<string, number> = {};
    const weighted: Record<string, { total: number; weight: number }> = {};
    let count = 0;
    event.api.forEachNodeAfterFilter((node) => {
      if (!node.data) return;
      const data = node.data as Record<string, unknown>;
      count += 1;
      for (const field of sumsRef.current) sums[field] = (sums[field] ?? 0) + (Number(data[field]) || 0);
      for (const { field, weight } of averagesRef.current) {
        const w = Number(data[weight]) || 0;
        const entry = (weighted[field] ??= { total: 0, weight: 0 });
        entry.total += (Number(data[field]) || 0) * w;
        entry.weight += w;
      }
    });
    for (const [field, { total, weight }] of Object.entries(weighted)) if (weight > 0) sums[field] = Math.round(total / weight);
    setStats((prev) =>
      prev.count === count && Object.keys({ ...prev.sums, ...sums }).every((key) => prev.sums[key] === sums[key]) ? prev : { count, sums },
    );
  }, []);

  // Dòng tổng lấy nhãn ở cột `labelField`, các cột khác giữ cách hiển thị của mình.
  const columnDefs = useMemo<ColDef<T>[]>(
    () =>
      columns.map((column) => {
        if ((column.field as string | undefined) !== labelField) return column;
        const original = column.valueFormatter;
        return {
          ...column,
          valueFormatter: (p) => {
            const label = (p.data as TotalRow | undefined)?.totalLabel;
            if (label) return label;
            return typeof original === 'function' ? original(p) : String(p.value ?? '');
          },
        };
      }),
    [columns, labelField],
  );

  const total = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, ...stats.sums } as unknown as T], [stats]);
  const rowId = useCallback(
    (params: GetRowIdParams<T>) => ((params.data as TotalRow).totalLabel ? '__total__' : (getRowId?.(params.data) ?? '')),
    [getRowId],
  );

  return <DataGrid<T> {...rest} rowData={rows} columnDefs={columnDefs} pinnedBottomRowData={total} getRowId={rowId} onModelUpdated={onModelUpdated} />;
}
