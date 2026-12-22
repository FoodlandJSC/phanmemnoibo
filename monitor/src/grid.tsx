import { useMemo } from 'react';
import { AgGridReact, type AgGridReactProps } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';
import { AG_GRID_LOCALE_VI } from './localeVi';

/** Lưới AG Grid Community với tiếng Việt, sắp xếp và lọc theo cột. */
export function DataGrid<T>({ defaultColDef, ...rest }: Omit<AgGridReactProps<T>, 'localeText'>) {
  const merged = useMemo<ColDef<T>>(() => ({ sortable: true, resizable: true, filter: true, floatingFilter: true, ...defaultColDef }), [defaultColDef]);
  return (
    <div className="ag-theme-quartz foodland-grid" style={{ height: '100%', width: '100%' }}>
      <AgGridReact<T> localeText={AG_GRID_LOCALE_VI} defaultColDef={merged} animateRows={false} {...rest} />
    </div>
  );
}
