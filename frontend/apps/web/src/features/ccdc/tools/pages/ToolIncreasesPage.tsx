import { useMemo, useState } from 'react';
import {
  DeleteOutlined,
  EditOutlined,
  FileExcelOutlined,
  FilterOutlined,
  MessageOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { Tool, ToolAllocation } from '@foodland/shared';
import { useToolTypes } from '@/features/ccdc/tool-types';
import { DataGrid, DetailGrid, useListGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { ToolFormModal } from '../components/ToolFormModal';
import { allocationColumns } from '../config/gridColumns';
import { useDeleteTool, useTools } from '../hooks/useTools';

type Row = Tool & { typeName: string; totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const DETAIL_COLUMNS = allocationColumns(false);
const money = { type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;

/** Cột danh sách "Ghi tăng" theo ảnh MISA 08/12/2026. */
const columns: ColDef<Row>[] = [
  { field: 'recordDate', headerName: 'Ngày ghi tăng', width: 130, cellDataType: 'dateString', valueFormatter: (p) => fmtDate(p.value as string | null), cellStyle: { textAlign: 'center' } },
  { field: 'voucherNo', headerName: 'Số chứng từ', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'code', headerName: 'Mã CCDC', width: 140 },
  { field: 'name', headerName: 'Tên CCDC', width: 240 },
  { field: 'typeName', headerName: 'Loại công cụ dụng cụ', width: 210 },
  { field: 'reason', headerName: 'Lý do ghi tăng', width: 220 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'quantity', headerName: 'Số lượng ghi tăng', width: 150, ...money },
  { field: 'amount', headerName: 'Giá trị ghi tăng', width: 150, ...money },
  { field: 'periods', headerName: 'Số kỳ phân bổ', width: 130, ...money },
  { field: 'periodAmount', headerName: 'Số tiền phân bổ hàng kỳ', width: 190, ...money },
  { field: 'pendingAccount', headerName: 'TK chờ phân bổ', width: 150 },
];

const initialPeriod = (): PeriodValue => {
  const [from, to] = getPeriodRange('thisYear');
  return { period: 'thisYear', from, to };
};
const toRange = (value: PeriodValue) => ({ from: value.from.format(ISO_DATE), to: value.to.format(ISO_DATE) });

/** Công cụ dụng cụ → Ghi tăng. CCDC khai báo đầu kỳ không hiện ở đây (xem Sổ theo dõi). */
export function ToolIncreasesPage() {
  const { message, modal } = useAppApi();
  const list = useTools();
  const types = useToolTypes();
  const remove = useDeleteTool();
  const { apiRef, selectedId, setSelectedId, stats, gridProps } = useListGrid<Row>();
  const [period, setPeriod] = useState<PeriodValue>(initialPeriod);
  const [applied, setApplied] = useState(() => toRange(initialPeriod()));
  const [form, setForm] = useState<{ id: string | null } | null>(null);

  const rows = useMemo<Row[]>(
    () =>
      (list.data ?? [])
        .filter((t) => !t.isOpening && t.recordDate >= applied.from && t.recordDate <= applied.to)
        .map((t) => ({ ...t, typeName: types.data?.find((x) => x.id === t.typeId)?.name ?? '' })),
    [list.data, types.data, applied],
  );
  const selected = rows.find((r) => r.id === selectedId);
  const totalRow = useMemo(
    () => [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${stats.count}`,
        quantity: rows.reduce((s, r) => s + r.quantity, 0),
        amount: rows.reduce((s, r) => s + r.amount, 0),
        periodAmount: rows.reduce((s, r) => s + r.periodAmount, 0),
      } as Row,
    ],
    [stats.count, rows],
  );
  const detail: ToolAllocation[] = selected?.allocations ?? [];

  const openCreate = () => setForm({ id: null });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa chứng từ ghi tăng',
      content: `Bạn có chắc muốn xóa "${selected.voucherNo}" (${selected.name}) không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => selected && setForm({ id: selected.id }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: () => apiRef.current && downloadCsv('ghi-tang-ccdc', apiRef.current.getDataAsCsv({ skipPinnedBottom: true }) ?? '') },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, onClick: notReady },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={period} onChange={setPeriod} loading={list.isFetching} onFetch={() => { setApplied(toRange(period)); void list.refetch(); }} />
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && setForm({ id: event.data.id })}
        />
      </div>
      <div className="page-detail-tab">Thiết lập phân bổ</div>
      <div className="page-detail">
        <DetailGrid<ToolAllocation> rows={detail} columns={DETAIL_COLUMNS} labelField="objectCode" sumFields={['rate']} defaultColDef={DETAIL_COL_DEF} getRowId={(row) => row.id} />
      </div>
      {form && <ToolFormModal id={form.id} onClose={() => setForm(null)} />}
    </div>
  );
}
