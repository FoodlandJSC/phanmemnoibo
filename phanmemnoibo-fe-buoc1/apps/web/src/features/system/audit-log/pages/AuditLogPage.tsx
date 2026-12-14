import { useMemo, useRef, useState } from 'react';
import {
  FileExcelOutlined,
  FilterOutlined,
  FolderOpenOutlined,
  MessageOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import type { AuditEntry, AuditQuery } from '@foodland/shared';
import type { ColDef, ProcessCellForExportParams } from 'ag-grid-community';
import { DataGrid, useListGrid } from '@/shared/grid';
import { downloadCsv } from '@/shared/lib/download';
import { getPeriodRange } from '@/shared/lib/period';
import { Button, PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { EntryDetail } from '../components/EntryDetail';
import { auditColumns, formatAt, type AuditRow } from '../config/columns';
import { readLogFile, saveLogFile } from '../config/logFile';
import { useAuditLog } from '../hooks/useAuditLog';

const GRID_DEFAULT_COL_DEF: ColDef = {};

const toQuery = ({ from, to }: PeriodValue): AuditQuery => ({ from: from.format('YYYY-MM-DD'), to: to.format('YYYY-MM-DD') });

const exportValue = (params: ProcessCellForExportParams) =>
  params.column.getColId() === 'at' ? formatAt(params.value as string) : (params.value as string);

const initialPeriod = (): PeriodValue => {
  const [from, to] = getPeriodRange('thisMonth');
  return { period: 'thisMonth', from, to };
};

/** Nhật ký không ai được xóa, kể cả ADMIN. */
export function AuditLogPage() {
  const { message } = useAppApi();
  const [period, setPeriod] = useState(initialPeriod);
  const [query, setQuery] = useState(() => toQuery(period));
  const list = useAuditLog(query);
  const [opened, setOpened] = useState<{ name: string; entries: AuditEntry[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { apiRef, selectedId, setSelectedId, stats, gridProps } = useListGrid<AuditRow>();

  const rows: AuditRow[] = opened?.entries ?? list.data ?? [];
  const selected = rows.find((r) => r.id === selectedId);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as AuditRow], [stats.count]);

  const reload = () => {
    setOpened(null);
    setSelectedId(null);
    const next = toQuery(period);
    if (next.from === query.from && next.to === query.to) void list.refetch();
    else setQuery(next);
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setOpened({ name: file.name, entries: await readLogFile(file) });
      setSelectedId(null);
    } catch (error) {
      void message.error((error as Error).message);
    }
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const actions: ToolbarAction[] = [
    { key: 'open-file', label: 'Mở tệp nhật ký...', icon: <FolderOpenOutlined />, onClick: () => fileInput.current?.click() },
    {
      key: 'save-file',
      label: 'Cất tệp nhật ký',
      icon: <SaveOutlined />,
      title: 'Lưu các dòng trong kỳ đang xem về máy',
      disabled: Boolean(opened) || rows.length === 0,
      onClick: () => saveLogFile(`nhat-ky-${query.from}-den-${query.to}.json`, rows),
    },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất file CSV (mở được bằng Excel)',
      onClick: () =>
        apiRef.current &&
        downloadCsv('nhat-ky-truy-cap', apiRef.current.getDataAsCsv({ skipPinnedBottom: true, processCellCallback: exportValue }) ?? ''),
    },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: reload },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Nhật ký truy cập</h1>
      <Toolbar actions={actions} />
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={reload} loading={list.isFetching} />
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          void openFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {opened && (
        <div className="audit-file">
          <span>
            Đang xem tệp <strong>{opened.name}</strong>, không phải nhật ký hiện tại.
          </span>
          <Button size="small" onClick={() => setOpened(null)}>
            Đóng tệp
          </Button>
        </div>
      )}
      <div className="page-grid">
        <DataGrid<AuditRow>
          {...gridProps}
          rowData={rows}
          columnDefs={auditColumns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={!opened && list.isFetching}
        />
      </div>
      <EntryDetail entry={selected} />
    </div>
  );
}
