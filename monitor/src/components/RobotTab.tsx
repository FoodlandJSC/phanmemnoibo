import { useMemo, useState } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { MonitorRobotRun } from '../types';
import { DataGrid } from '../grid';
import { useRobotRuns } from '../hooks';
import { dateTime, TONE } from './format';

const DEFAULT_COL_DEF: ColDef = {};
const KIND = { smoke: 'Kiểm tra đọc', flow: 'Vòng nghiệp vụ', load: 'Kiểm tải' } as const;
const COMMANDS = [
  ['Đọc mọi danh sách, báo cáo, đối soát (không ghi)', 'pnpm robot smoke'],
  ['Một vòng mua, bán, trả hàng, thu, chi rồi kiểm số', 'pnpm robot flow --allow-write'],
  ['20 người dùng đồng thời trong 60 giây (đọc)', 'pnpm robot load --users 20 --seconds 60'],
  ['Như trên, có thêm và xóa phiếu chi cùng lúc', 'pnpm robot load --users 20 --seconds 60 --allow-write'],
  ['Chạy cả ba', 'pnpm robot all --allow-write'],
];

/** Kết quả các lần chạy robot kiểm thử (robot/robot.mjs gửi về đây). */
export function RobotTab({ every }: { every: number }) {
  const runs = useRobotRuns(every ? 10_000 : 0);
  const [selected, setSelected] = useState<number | null>(null);
  const list = runs.data ?? [];
  const current = list.find((r) => r.id === selected) ?? list[0];

  const runCols = useMemo<ColDef<MonitorRobotRun>[]>(() => [
    { headerName: 'Lúc', field: 'startedAt', width: 150, valueFormatter: (p) => dateTime(p.value as string), sort: 'desc' },
    { headerName: 'Loại', field: 'kind', width: 120, valueFormatter: (p) => KIND[p.value as keyof typeof KIND] },
    { headerName: 'Kết quả', width: 140, valueGetter: (p) => (p.data ? (p.data.failed ? 'lỗi' : 'đạt') : ''), cellRenderer: (p: { data?: MonitorRobotRun }) => { const bad = (p.data?.failed ?? 0) > 0; const t = bad ? TONE.fail : TONE.ok; return <span style={{ color: t.color, fontWeight: 600 }}>{t.icon} {p.data?.passed} đạt{bad ? `, ${p.data?.failed} lỗi` : ''}</span>; } },
    { headerName: 'Thời gian', field: 'durationMs', width: 100, type: 'numericColumn', valueFormatter: (p) => `${((p.value as number) / 1000).toFixed(1)} giây` },
    { headerName: 'Mục tiêu', field: 'target', flex: 1, minWidth: 160 },
  ], []);
  const stepCols = useMemo<ColDef<MonitorRobotRun['steps'][number]>[]>(() => [
    { headerName: '', field: 'ok', width: 50, cellRenderer: (p: { value: boolean }) => { const t = p.value ? TONE.ok : TONE.fail; return <span style={{ color: t.color, fontWeight: 700 }}>{t.icon}</span>; } },
    { headerName: 'Bước', field: 'name', flex: 1, minWidth: 280 },
    { headerName: 'Thời gian (ms)', field: 'ms', width: 120, type: 'numericColumn' },
    { headerName: 'Ghi chú', field: 'detail', flex: 1, minWidth: 260, tooltipField: 'detail' },
  ], []);

  return (
    <div style={{ display: 'grid', gridTemplateRows: 'auto minmax(120px, 0.7fr) auto minmax(160px, 1.3fr)', gap: 8, height: '100%' }}>
      <details open={list.length === 0} style={{ background: '#fff', border: '1px solid var(--fl-border)', borderRadius: 6, padding: '6px 10px' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Cách chạy robot kiểm thử</summary>
        <div style={{ fontSize: 12, marginTop: 4 }}>
          Mở terminal thứ hai trong thư mục <code>monitor/</code> (thêm <code>--url http://...</code> để thử máy chủ khác; đối soát số liệu chỉ chạy khi trùng máy chủ đang theo dõi). Lệnh có <code>--allow-write</code> ghi dữ liệu mã ROBOT- rồi xóa phiếu đi, nên chỉ chạy trên CSDL thử hoặc bản sao.
          <table style={{ marginTop: 4, borderCollapse: 'collapse' }}>
            <tbody>{COMMANDS.map(([what, cmd]) => <tr key={cmd}><td style={{ padding: '1px 14px 1px 0' }}>{what}</td><td><code>{cmd}</code></td></tr>)}</tbody>
          </table>
        </div>
      </details>
      <div style={{ minHeight: 0 }}>
        <DataGrid<MonitorRobotRun> rowData={list} columnDefs={runCols} defaultColDef={DEFAULT_COL_DEF} getRowId={(p) => String(p.data.id)} rowSelection="single" onRowClicked={(e) => setSelected(e.data?.id ?? null)} overlayNoRowsTemplate="Chưa có lần chạy nào. Chạy robot theo hướng dẫn ở trên, kết quả sẽ hiện ở đây." />
      </div>
      <div style={{ fontSize: 12 }}>
        {current ? (
          <>
            <b>{KIND[current.kind]}</b> lúc {dateTime(current.startedAt)}.{' '}
            {Object.entries(current.summary).map(([k, v]) => <span key={k} style={{ marginRight: 12 }}>{k}: <b>{String(v)}</b></span>)}
          </>
        ) : null}
      </div>
      <div style={{ minHeight: 0 }}>
        <DataGrid rowData={current?.steps ?? []} columnDefs={stepCols} defaultColDef={DEFAULT_COL_DEF} />
      </div>
    </div>
  );
}
