import { useMemo } from 'react';
import type { ColDef } from 'ag-grid-community';
import type { MonitorDatabase } from '../types';
import { DataGrid } from '../grid';
import { Alert, Spin } from 'antd';
import { fmtNumber } from '../format';
import { useDatabase } from '../hooks';
import { bytes } from './format';
import { Tile, Tiles } from './Tile';

const DEFAULT_COL_DEF: ColDef = {};

export function DatabaseTab({ every }: { every: number }) {
  const db = useDatabase(every ? 10_000 : 0);
  const d = db.data;
  const runningCols = useMemo<ColDef<MonitorDatabase['running'][number]>[]>(() => [
    { headerName: 'PID', field: 'pid', width: 80 },
    { headerName: 'Trạng thái', field: 'state', width: 130 },
    { headerName: 'Đã chạy (giây)', field: 'seconds', width: 120, type: 'numericColumn', sort: 'desc' },
    { headerName: 'Đang chờ', field: 'wait', width: 110, valueFormatter: (p) => (p.value as string | null) ?? '' },
    { headerName: 'Câu truy vấn', field: 'query', flex: 1, minWidth: 300, tooltipField: 'query' },
  ], []);
  const tableCols = useMemo<ColDef<MonitorDatabase['tables'][number]>[]>(() => [
    { headerName: 'Bảng', field: 'name', flex: 1, minWidth: 180 },
    { headerName: 'Số dòng (ước tính)', field: 'rows', width: 140, type: 'numericColumn', valueFormatter: (p) => fmtNumber(p.value as number) },
    { headerName: 'Dung lượng', field: 'bytes', width: 110, type: 'numericColumn', sort: 'desc', valueFormatter: (p) => bytes(p.value as number) },
    { headerName: 'Quét toàn bảng', field: 'seqScans', width: 120, type: 'numericColumn', valueFormatter: (p) => fmtNumber(p.value as number) },
    { headerName: 'Quét theo chỉ mục', field: 'indexScans', width: 130, type: 'numericColumn', valueFormatter: (p) => fmtNumber(p.value as number) },
  ], []);
  if (db.isError) return <Alert type="error" showIcon message={db.error.message} />;
  if (!d) return <Spin />;
  const used = d.connections.reduce((t, c) => t + c.count, 0);
  const rollbackPct = d.commits + d.rollbacks ? (d.rollbacks / (d.commits + d.rollbacks)) * 100 : 0;

  return (
    <div style={{ display: 'grid', gridTemplateRows: 'auto 170px minmax(200px, 1fr)', gap: 8, height: '100%' }}>
      <Tiles>
        <Tile label={`CSDL ${d.name}`} value={bytes(d.sizeBytes)} hint="dung lượng" />
        <Tile label="Kết nối" value={`${used}/${d.maxConnections}`} tone={used > d.maxConnections * 0.8 ? 'warn' : undefined} hint={d.connections.map((c) => `${c.state}: ${c.count}`).join(', ')} />
        <Tile label="Tỉ lệ đọc từ bộ nhớ đệm" value={d.cacheHitPct === null ? '—' : `${d.cacheHitPct}%`} tone={d.cacheHitPct !== null && d.cacheHitPct < 95 ? 'warn' : 'ok'} hint="dưới 95% là thiếu RAM cho CSDL" />
        <Tile label="Khóa đang chờ" value={d.waitingLocks} tone={d.waitingLocks ? 'warn' : 'ok'} hint="giao dịch chờ nhau" />
        <Tile label="Deadlock" value={d.deadlocks} tone={d.deadlocks ? 'fail' : 'ok'} hint="từ khi tạo CSDL" />
        <Tile label="Giao dịch hoàn tác" value={`${rollbackPct.toFixed(1)}%`} hint={`${fmtNumber(d.rollbacks)} / ${fmtNumber(d.commits + d.rollbacks)}`} />
        <Tile label="Tệp tạm" value={bytes(d.tempBytes)} hint="nhiều: truy vấn sắp xếp quá lớn" />
      </Tiles>
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 12, margin: '2px 0' }}>Truy vấn đang chạy ngay lúc này ({d.running.length})</div>
        <div style={{ flex: 1, minHeight: 0 }}><DataGrid rowData={d.running} columnDefs={runningCols} defaultColDef={DEFAULT_COL_DEF} overlayNoRowsTemplate="Không có truy vấn nào đang chạy." /></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 12, margin: '2px 0' }}>15 bảng lớn nhất</div>
        <div style={{ flex: 1, minHeight: 0 }}><DataGrid rowData={d.tables} columnDefs={tableCols} defaultColDef={DEFAULT_COL_DEF} /></div>
      </div>
    </div>
  );
}
