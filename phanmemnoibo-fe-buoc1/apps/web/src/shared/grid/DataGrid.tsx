import { useMemo } from 'react';
import { AgGridReact, type AgGridReactProps } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { AG_GRID_LOCALE_VI } from './localeVi';

export type DataGridProps<T> = Omit<AgGridReactProps<T>, 'localeText'>;

/**
 * Lớp bọc AG Grid (bản Community): giao diện, tiếng Việt, và mặc định giống lưới MISA
 * (sắp xếp, đổi độ rộng cột, hàng lọc theo cột).
 *
 * Lưu ý: truyền `defaultColDef` là hằng số khai báo ngoài component để tránh tạo mới mỗi lần render.
 */
export function DataGrid<T>({ defaultColDef, ...rest }: DataGridProps<T>) {
  const mergedColDef = useMemo<ColDef<T>>(
    () => ({
      sortable: true,
      resizable: true,
      filter: true,
      floatingFilter: true,
      ...defaultColDef,
    }),
    [defaultColDef],
  );

  return (
    <div className="ag-theme-quartz foodland-grid" style={{ height: '100%', width: '100%' }}>
      <AgGridReact<T>
        localeText={AG_GRID_LOCALE_VI}
        defaultColDef={mergedColDef}
        animateRows={false}
        {...rest}
      />
    </div>
  );
}
