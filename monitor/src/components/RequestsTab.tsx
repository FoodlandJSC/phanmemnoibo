import { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { MonitorRequest } from '../types';
import { DataGrid } from '../grid';
import { Alert, Input, Segmented } from 'antd';
import { useRequests } from '../hooks';
import { clock, TONE } from './format';

const DEFAULT_COL_DEF: ColDef = {};

const statusTone = (s: number) => (s >= 500 ? TONE.fail : s >= 400 ? TONE.warn : TONE.ok);

/** Nhật ký yêu cầu API gần nhất (tối đa 300 dòng): ai gọi gì, mất bao lâu, bao nhiêu thời gian chờ CSDL, lỗi gì. */
export function RequestsTab({ every }: { every: number }) {
  const [mode, setMode] = useState<'all' | 'errors' | 'slow'>('all');
  const [route, setRoute] = useState('');
  const filter = `${mode === 'errors' ? '&errors=1' : mode === 'slow' ? '&minMs=500' : ''}${route ? `&route=${encodeURIComponent(route)}` : ''}`;
  const requests = useRequests(filter, every);
  const [selected, setSelected] = useState<MonitorRequest | null>(null);

  const columns = useMemo<ColDef<MonitorRequest>[]>(() => [
    { headerName: 'Giờ', field: 'at', width: 90, valueFormatter: (p) => clock(p.value as number), sort: 'desc' },
    { headerName: 'Phương thức', field: 'method', width: 90 },
    { headerName: 'Đường dẫn', field: 'route', flex: 1, minWidth: 220 },
    { headerName: 'Mã', field: 'status', width: 120, cellRenderer: (p: { value: number }) => { const t = statusTone(p.value); return <span style={{ color: t.color, fontWeight: 600 }}>{t.icon} {p.value}</span>; } },
    { headerName: 'Thời gian (ms)', field: 'ms', width: 110, type: 'numericColumn', cellStyle: (p) => ((p.value as number) >= 1000 ? { color: TONE.warn.color, fontWeight: 600 } : undefined) },
    { headerName: 'Truy vấn CSDL (ms, cộng dồn)', field: 'dbMs', width: 170, type: 'numericColumn' },
    { headerName: 'Số truy vấn', field: 'queries', width: 90, type: 'numericColumn', cellStyle: (p) => ((p.value as number) >= 30 ? { color: TONE.warn.color, fontWeight: 600 } : undefined) },
    { headerName: 'Người dùng', field: 'user', width: 140, valueFormatter: (p) => (p.value as string | null) ?? '(chưa đăng nhập)' },
    { headerName: 'IP', field: 'ip', width: 120 },
    { headerName: 'Thông báo lỗi', field: 'error', flex: 1, minWidth: 220 },
  ], []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 8 }}>
      {requests.isError && <Alert type="error" showIcon message={requests.error.message} />}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <Segmented value={mode} onChange={(v) => setMode(v as typeof mode)} options={[{ label: 'Tất cả', value: 'all' }, { label: 'Chỉ lỗi', value: 'errors' }, { label: 'Chậm (từ 500 ms)', value: 'slow' }]} />
        <Input allowClear placeholder="Lọc theo đường dẫn, ví dụ sales-vouchers" style={{ width: 300 }} value={route} onChange={(e) => setRoute(e.target.value)} />
        <span style={{ color: 'var(--fl-muted)', fontSize: 12 }}>{requests.data?.length ?? 0} dòng gần nhất. Chọn một dòng để xem chi tiết lỗi.</span>
      </div>
      <div style={{ flex: 1, minHeight: 200 }}>
        <DataGrid<MonitorRequest> rowData={requests.data ?? []} columnDefs={columns} defaultColDef={DEFAULT_COL_DEF} getRowId={(p) => String(p.data.id)} rowSelection="single" onRowClicked={(e) => setSelected(e.data ?? null)} />
      </div>
      {selected && (selected.error || selected.detail) && (
        <div style={{ background: '#fff', border: '1px solid var(--fl-border)', borderRadius: 6, padding: 8, fontSize: 12 }}>
          <b>{selected.method} {selected.route}</b> → {selected.status} lúc {clock(selected.at)}
          {selected.error && <div>Thông báo cho người dùng: {selected.error}</div>}
          {selected.detail && <pre style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap', color: TONE.fail.color }}>{selected.detail}</pre>}
        </div>
      )}
    </div>
  );
}
