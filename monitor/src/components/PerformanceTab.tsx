import { useMemo } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { MonitorRoute } from '../types';
import { DataGrid } from '../grid';
import { useRoutes, useSlowQueries } from '../hooks';
import { clock, TONE } from './format';

const DEFAULT_COL_DEF: ColDef = {};

/** Gợi ý nguyên nhân cho từng chức năng: nghẽn ở CSDL, gọi CSDL quá nhiều lần (N+1), hay chậm do tính toán. */
function diagnose(r: MonitorRoute): string {
  if (r.err5 > 0) return 'Có lỗi hệ thống';
  if (r.avgQueries >= 30) return 'Gọi CSDL quá nhiều lần (nghi N+1)';
  if (r.avgMs >= 300 && r.dbShare >= 0.6) return 'Nghẽn ở CSDL (truy vấn nặng, thiếu chỉ mục)';
  if (r.avgMs >= 300) return 'Chậm do tính toán trong ứng dụng';
  return '';
}

const num = (header: string, field: keyof MonitorRoute, width = 100): ColDef<MonitorRoute> => ({ headerName: header, field, width, type: 'numericColumn' });

export function PerformanceTab({ window, every }: { window: string; every: number }) {
  const routes = useRoutes(window, every);
  const slow = useSlowQueries(every);

  const columns = useMemo<ColDef<MonitorRoute>[]>(() => [
    { headerName: 'Phương thức', field: 'method', width: 90 },
    { headerName: 'Đường dẫn', field: 'route', flex: 1, minWidth: 240 },
    num('Số lần', 'count', 80),
    { ...num('Lỗi 4xx', 'err4', 80) },
    { ...num('Lỗi 5xx', 'err5', 80), cellStyle: (p) => ((p.value as number) > 0 ? { color: TONE.fail.color, fontWeight: 600 } : undefined) },
    num('TB (ms)', 'avgMs', 90),
    num('p50 (ms)', 'p50Ms', 90),
    { ...num('p95 (ms)', 'p95Ms', 90), sort: 'desc', cellStyle: (p) => ((p.value as number) >= 1000 ? { color: TONE.warn.color, fontWeight: 600 } : undefined) },
    num('Lớn nhất (ms)', 'maxMs', 110),
    num('Truy vấn CSDL TB (ms)', 'avgDbMs', 160),
    num('Truy vấn TB', 'avgQueries', 100),
    { headerName: 'CSDL / tổng', field: 'dbShare', width: 120, type: 'numericColumn', valueFormatter: (p) => `${Math.round((p.value as number) * 100)}%` },
    { headerName: 'Nhận định', flex: 1, minWidth: 280, valueGetter: (p) => (p.data ? diagnose(p.data) : ''), cellStyle: (p) => (p.value ? { color: TONE.warn.color, fontWeight: 600 } : undefined) },
  ], []);

  const groupCols = useMemo<ColDef<NonNullable<typeof slow.data>['groups'][number]>[]>(() => [
    { headerName: 'Câu truy vấn (mẫu, không kèm dữ liệu)', field: 'sql', flex: 1, minWidth: 300, tooltipField: 'sql' },
    { headerName: 'Số lần chậm', field: 'count', width: 100, type: 'numericColumn' },
    { headerName: 'Tổng (ms)', field: 'totalMs', width: 100, type: 'numericColumn', sort: 'desc' },
    { headerName: 'Lớn nhất (ms)', field: 'maxMs', width: 110, type: 'numericColumn' },
  ], []);
  const recentCols = useMemo<ColDef<NonNullable<typeof slow.data>['recent'][number]>[]>(() => [
    { headerName: 'Giờ', field: 'at', width: 90, valueFormatter: (p) => clock(p.value as number) },
    { headerName: 'Thời gian (ms)', field: 'ms', width: 110, type: 'numericColumn' },
    { headerName: 'Chức năng đang gọi', field: 'route', width: 240, valueFormatter: (p) => (p.value as string | null) ?? '(ngoài yêu cầu)' },
    { headerName: 'Câu truy vấn', field: 'sql', flex: 1, minWidth: 300, tooltipField: 'sql', cellStyle: (p) => (p.data?.failed ? { color: TONE.fail.color } : undefined) },
  ], []);

  return (
    <div style={{ display: 'grid', gridTemplateRows: 'minmax(180px, 1.3fr) auto minmax(150px, 1fr)', gap: 8, height: '100%' }}>
      <div style={{ minHeight: 0 }}>
        <DataGrid<MonitorRoute> rowData={routes.data ?? []} columnDefs={columns} defaultColDef={DEFAULT_COL_DEF} getRowId={(p) => `${p.data.method} ${p.data.route}`} />
      </div>
      <div style={{ color: 'var(--fl-muted)', fontSize: 12 }}>
        {routes.isError && <b style={{ color: TONE.fail.color }}>{routes.error.message} </b>}
        Truy vấn chậm là câu chạy từ {slow.data?.threshold ?? 100} ms trở lên ({slow.data?.recent.length ?? 0} câu gần nhất). Nhiều câu giống nhau lặp lại thường là thiếu chỉ mục hoặc bị gọi trong vòng lặp.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, minHeight: 0 }}>
        <DataGrid rowData={slow.data?.groups ?? []} columnDefs={groupCols} defaultColDef={DEFAULT_COL_DEF} />
        <DataGrid rowData={slow.data?.recent ?? []} columnDefs={recentCols} defaultColDef={DEFAULT_COL_DEF} />
      </div>
    </div>
  );
}
