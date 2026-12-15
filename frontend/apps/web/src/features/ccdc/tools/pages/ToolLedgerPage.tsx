import { useMemo, useState } from 'react';
import { FileExcelOutlined, FilterOutlined, MessageOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import type { ColDef, ColGroupDef } from 'ag-grid-community';
import { buildGroupTree, codesInGroup, costItemTotal, flattenGroupTree, toolDecreasedQuantity, toolRemaining, toolRemainingPeriods, TOOL_DECREASE_REASON_LABEL, type Tool, type ToolUsage } from '@foodland/shared';
import { useToolTypes } from '@/features/ccdc/tool-types';
import { useDepartments } from '@/features/catalog/departments';
import { DataGrid, DetailGrid, useListGrid } from '@/shared/grid';
import type { Dayjs } from 'dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, PERIOD_OPTIONS, type PeriodKey } from '@/shared/lib/period';
import { Button, DatePicker, Radio, Select, Tabs, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { CostAllocationFlow } from '../components/CostAllocationFlow';
import { ToolDecreaseFormModal } from '../components/ToolDecreaseFormModal';
import { ToolFormModal } from '../components/ToolFormModal';
import { useCostAllocations } from '../hooks/useCostAllocations';
import { useToolDecreases } from '../hooks/useToolDecreases';
import { useTools } from '../hooks/useTools';
import { exportGrid } from '@/shared/grid/exportGrid';

type LedgerFilter = 'all' | 'unallocated' | 'allocated' | 'increased' | 'decreased' | 'adjusted';
const FILTERS: { value: LedgerFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'unallocated', label: 'Chưa phân bổ hết' },
  { value: 'allocated', label: 'Đã phân bổ hết' },
  { value: 'increased', label: 'Tăng trong kỳ' },
  { value: 'decreased', label: 'Giảm trong kỳ' },
  { value: 'adjusted', label: 'Điều chỉnh trong kỳ' },
];
const IN_PERIOD: LedgerFilter[] = ['increased', 'decreased', 'adjusted'];

type ByTool = Tool & { typeName: string; decreased: number; remainingQuantity: number; remainingPeriods: number; allocated: number; remaining: number; totalLabel?: string };
type ByUnit = { id: string; code: string; name: string; unit: string; departmentName: string; increased: number; decreased: number; remainingQuantity: number; value: number; allocated: number; remaining: number; totalLabel?: string };
type VoucherRow = { id: string; source: 'tool' | 'allocation' | 'decrease'; voucherDate: string; voucherNo: string; description: string; amount: number; typeName: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const money = { type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;
const date = { cellStyle: { textAlign: 'center' }, valueFormatter: (p: { value?: unknown }) => fmtDate(p.value as string | null) } as const;

const toolColumns: ColDef<ByTool>[] = [
  { field: 'code', headerName: 'Mã CCDC', width: 130, pinned: 'left', valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'name', headerName: 'Tên CCDC', width: 220, pinned: 'left' },
  { field: 'typeName', headerName: 'Loại CCDC', width: 180 },
  { field: 'reason', headerName: 'Lý do ghi tăng', width: 180 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'recordDate', headerName: 'Ngày ghi tăng', width: 130, ...date },
  { field: 'periods', headerName: 'Số kỳ phân bổ', width: 130, ...money },
  { field: 'remainingPeriods', headerName: 'Số kỳ phân bổ còn lại', width: 170, ...money },
  { field: 'quantity', headerName: 'Số lượng ghi tăng', width: 150, ...money },
  { field: 'decreased', headerName: 'Số lượng ghi giảm', width: 150, ...money },
  { field: 'remainingQuantity', headerName: 'Số lượng còn lại', width: 140, ...money },
  { field: 'amount', headerName: 'Giá trị CCDC', width: 140, ...money },
  { field: 'allocated', headerName: 'Giá trị đã phân bổ', width: 160, ...money },
  { field: 'remaining', headerName: 'Giá trị còn lại', width: 140, ...money },
  { field: 'pendingAccount', headerName: 'TK chờ phân bổ', width: 140 },
];

const unitColumns: (ColDef<ByUnit> | ColGroupDef<ByUnit>)[] = [
  { field: 'code', headerName: 'Mã CCDC', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'name', headerName: 'Tên CCDC', width: 240 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'departmentName', headerName: 'Đơn vị sử dụng', width: 220 },
  { field: 'increased', headerName: 'Số lượng tăng', width: 130, ...money },
  { field: 'decreased', headerName: 'Số lượng giảm', width: 130, ...money },
  { field: 'remainingQuantity', headerName: 'Số lượng còn lại', width: 140, ...money },
  {
    headerName: 'Giá trị của CCDC còn lại',
    headerClass: 'header-center',
    children: [
      { field: 'value', headerName: 'Tổng giá trị', width: 140, ...money },
      { field: 'allocated', headerName: 'Số đã phân bổ', width: 150, ...money },
      { field: 'remaining', headerName: 'Số còn lại', width: 160, ...money },
    ],
  },
];

const usageDetailColumns: ColDef<ToolUsage>[] = [
  { field: 'departmentName', headerName: 'Đơn vị sử dụng', width: 300 },
  { field: 'quantity', headerName: 'Số lượng', flex: 1, minWidth: 160, ...money },
];

const sum = <T,>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);

/** Công cụ dụng cụ → Sổ theo dõi CCDC (ảnh MISA 08/12/2026): theo công cụ dụng cụ và theo đơn vị sử dụng. */
export function ToolLedgerPage() {
  const { message } = useAppApi();
  const list = useTools();
  const types = useToolTypes();
  const departments = useDepartments();
  const allocations = useCostAllocations();
  const costVouchers = useMemo(() => allocations.data ?? [], [allocations.data]);
  const decreaseList = useToolDecreases();
  const decreases = useMemo(() => decreaseList.data ?? [], [decreaseList.data]);
  const [decreaseViewing, setDecreaseViewing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const toolGrid = useListGrid<ByTool>();
  const unitGrid = useListGrid<ByUnit>();

  const [filter, setFilter] = useState<LedgerFilter>('all');
  const [period, setPeriod] = useState<PeriodKey>('monthToDate');
  const [from, setFrom] = useState<Dayjs>(() => getPeriodRange('monthToDate')[0]);
  const [to, setTo] = useState<Dayjs>(() => getPeriodRange('monthToDate')[1]);
  const [range, setRange] = useState(() => ({ from: getPeriodRange('monthToDate')[0].format(ISO_DATE), to: getPeriodRange('monthToDate')[1].format(ISO_DATE) }));
  const [view, setView] = useState<'tool' | 'unit'>('tool');
  const [departmentCode, setDepartmentCode] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'usage' | 'voucher'>('usage');
  const [editing, setEditing] = useState<string | null>(null);

  const inPeriod = IN_PERIOD.includes(filter);
  const tools = useMemo(
    () =>
      (list.data ?? []).filter((t) => {
        if (filter === 'unallocated') return toolRemaining(t, costVouchers, decreases) > 0;
        if (filter === 'allocated') return toolRemaining(t, costVouchers, decreases) <= 0;
        if (filter === 'increased') return t.recordDate >= range.from && t.recordDate <= range.to;
        if (filter === 'decreased') return decreases.some((v) => v.voucherDate >= range.from && v.voucherDate <= range.to && v.lines.some((l) => l.toolId === t.id));
        // Chưa có chức năng Điều chỉnh.
        if (filter === 'adjusted') return false;
        return true;
      }),
    [list.data, filter, range, costVouchers, decreases],
  );

  const byTool = useMemo<ByTool[]>(
    () =>
      [...tools]
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((t) => {
          const decreased = toolDecreasedQuantity(t.id, decreases);
          const remaining = toolRemaining(t, costVouchers, decreases);
          // Phần ghi giảm chưa vào chứng từ phân bổ coi như đã hết giá trị: đã phân bổ = giá trị - còn lại.
          return {
            ...t,
            typeName: types.data?.find((x) => x.id === t.typeId)?.name ?? '',
            decreased,
            remainingQuantity: t.quantity - decreased,
            remainingPeriods: toolRemainingPeriods(t, costVouchers),
            allocated: t.amount - remaining,
            remaining,
          };
        }),
    [tools, types.data, costVouchers, decreases],
  );

  const departmentOptions = useMemo(
    () => flattenGroupTree(buildGroupTree(departments.data ?? [])).map((d) => ({ value: d.code, label: `${d.code} - ${d.name}`, depth: d.depth })),
    [departments.data],
  );
  const chosenDepartment = departmentCode ?? departmentOptions[0]?.value ?? '';

  const byUnit = useMemo<ByUnit[]>(() => {
    const codes = codesInGroup(departments.data ?? [], chosenDepartment);
    return byTool.flatMap((t) =>
      t.usages
        .filter((u) => codes.has(u.departmentCode))
        .map((u) => {
          const share = t.quantity > 0 ? u.quantity / t.quantity : 0;
          const decreased = toolDecreasedQuantity(t.id, decreases, u.departmentCode);
          return {
            id: `${t.id}-${u.id}`,
            code: t.code,
            name: t.name,
            unit: t.unit,
            departmentName: u.departmentName,
            increased: u.quantity,
            decreased,
            remainingQuantity: u.quantity - decreased,
            value: Math.round(t.amount * share),
            allocated: Math.round(t.allocated * share),
            remaining: Math.round(t.remaining * share),
          };
        }),
    );
  }, [byTool, departments.data, chosenDepartment, decreases]);

  const selected = byTool.find((t) => t.id === toolGrid.selectedId);
  const vouchers: VoucherRow[] = selected
    ? [
        {
          id: selected.id,
          source: 'tool',
          voucherDate: selected.recordDate,
          voucherNo: selected.voucherNo,
          description: selected.reason,
          amount: selected.amount,
          typeName: selected.isOpening ? 'Khai báo công cụ dụng cụ đầu kỳ' : 'Ghi tăng công cụ dụng cụ',
        },
        ...costVouchers
          .filter((v) => v.items.some((i) => i.toolId === selected.id))
          .map((v): VoucherRow => ({
            id: v.id,
            source: 'allocation',
            voucherDate: v.voucherDate,
            voucherNo: v.voucherNo,
            description: v.description,
            amount: v.items.filter((i) => i.toolId === selected.id).reduce((s, i) => s + costItemTotal(i), 0),
            typeName: 'Phân bổ chi phí công cụ dụng cụ',
          })),
        ...decreases
          .filter((v) => v.lines.some((l) => l.toolId === selected.id))
          .map((v): VoucherRow => ({
            id: v.id,
            source: 'decrease',
            voucherDate: v.voucherDate,
            voucherNo: v.voucherNo,
            description: TOOL_DECREASE_REASON_LABEL[v.reason],
            amount: v.lines.filter((l) => l.toolId === selected.id).reduce((s, l) => s + l.remainingValue, 0),
            typeName: 'Ghi giảm công cụ dụng cụ',
          })),
      ]
    : [];

  const voucherColumns = useMemo<ColDef<VoucherRow>[]>(
    () => [
      { field: 'voucherDate', headerName: 'Ngày chứng từ', width: 130, ...date },
      {
        field: 'voucherNo',
        headerName: 'Số chứng từ',
        width: 140,
        cellRenderer: (p: { data?: VoucherRow }) =>
          p.data ? <a onClick={() => p.data && (p.data.source === 'tool' ? setEditing(p.data.id) : p.data.source === 'decrease' ? setDecreaseViewing(p.data.id) : setViewing(p.data.id))}>{p.data.voucherNo}</a> : null,
      },
      { field: 'description', headerName: 'Diễn giải', width: 320 },
      { field: 'amount', headerName: 'Số tiền', width: 140, ...money },
      { field: 'typeName', headerName: 'Loại chứng từ', flex: 1, minWidth: 260 },
    ],
    [],
  );

  const toolTotal = useMemo(
    () => [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${byTool.length}`,
        quantity: sum(byTool, (r) => r.quantity),
        decreased: sum(byTool, (r) => r.decreased),
        remainingQuantity: sum(byTool, (r) => r.remainingQuantity),
        amount: sum(byTool, (r) => r.amount),
        allocated: sum(byTool, (r) => r.allocated),
        remaining: sum(byTool, (r) => r.remaining),
      } as ByTool,
    ],
    [byTool],
  );
  const unitTotal = useMemo(
    () => [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${byUnit.length}`,
        increased: sum(byUnit, (r) => r.increased),
        decreased: sum(byUnit, (r) => r.decreased),
        remainingQuantity: sum(byUnit, (r) => r.remainingQuantity),
        value: sum(byUnit, (r) => r.value),
        allocated: sum(byUnit, (r) => r.allocated),
        remaining: sum(byUnit, (r) => r.remaining),
      } as ByUnit,
    ],
    [byUnit],
  );

  const api = () => (view === 'tool' ? toolGrid.apiRef.current : unitGrid.apiRef.current);
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const actions: ToolbarAction[] = [
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng đang hiện ra file Excel',
      onClick: () => { const grid = api(); if (grid) exportGrid(grid, 'so-theo-doi-ccdc', 'Sổ theo dõi công cụ dụng cụ'); },
    },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => api()?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  const changePeriod = (next: PeriodKey) => {
    setPeriod(next);
    if (next === 'custom') return;
    const [f, t] = getPeriodRange(next);
    setFrom(f);
    setTo(t);
  };

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <div className="filter-bar">
        <Radio.Group value={filter} onChange={(event) => setFilter(event.target.value as LedgerFilter)} options={FILTERS} />
      </div>
      <div className="filter-bar">
        <label>Kỳ</label>
        <Select size="small" style={{ width: 200 }} disabled={!inPeriod} value={period} options={PERIOD_OPTIONS} onChange={changePeriod} />
        <label>Từ</label>
        <DatePicker size="small" allowClear={false} disabled={!inPeriod} format="DD/MM/YYYY" value={from} onChange={(d) => { if (d) { setPeriod('custom'); setFrom(d); } }} />
        <label>Đến</label>
        <DatePicker size="small" allowClear={false} disabled={!inPeriod} format="DD/MM/YYYY" value={to} onChange={(d) => { if (d) { setPeriod('custom'); setTo(d); } }} />
        <Button type="primary" size="small" loading={list.isFetching} onClick={() => { setRange({ from: from.format(ISO_DATE), to: to.format(ISO_DATE) }); void list.refetch(); }}>
          Lấy dữ liệu
        </Button>
      </div>
      <Tabs
        size="small"
        className="detail-tabs"
        activeKey={view}
        onChange={(key) => setView(key as 'tool' | 'unit')}
        items={[
          { key: 'tool', label: 'Theo công cụ dụng cụ' },
          { key: 'unit', label: 'Theo đơn vị sử dụng' },
        ]}
      />

      {view === 'tool' ? (
        <>
          <div className="page-grid">
            <DataGrid<ByTool> {...toolGrid.gridProps} rowData={byTool} columnDefs={toolColumns} defaultColDef={GRID_DEFAULT_COL_DEF} pinnedBottomRowData={toolTotal} loading={list.isFetching} />
          </div>
          <Tabs
            size="small"
            className="detail-tabs"
            activeKey={detailTab}
            onChange={(key) => setDetailTab(key as 'usage' | 'voucher')}
            items={[
              { key: 'usage', label: 'Đơn vị sử dụng' },
              { key: 'voucher', label: 'Chứng từ' },
            ]}
          />
          <div className="page-detail">
            {detailTab === 'usage' ? (
              <DetailGrid<ToolUsage> key="usage" rows={selected?.usages ?? []} columns={usageDetailColumns} labelField="departmentName" sumFields={['quantity']} defaultColDef={DETAIL_COL_DEF} getRowId={(row) => row.id} />
            ) : (
              <DetailGrid<VoucherRow> key="voucher" rows={vouchers} columns={voucherColumns} labelField="description" sumFields={['amount']} defaultColDef={DETAIL_COL_DEF} getRowId={(row) => row.id} />
            )}
          </div>
        </>
      ) : (
        <>
          <div className="filter-bar">
            <label>Đơn vị sử dụng</label>
            <Select
              size="small"
              style={{ width: 320 }}
              value={chosenDepartment}
              options={departmentOptions}
              optionRender={(option) => <span style={{ paddingLeft: option.data.depth * 14 }}>{option.label}</span>}
              onChange={setDepartmentCode}
            />
          </div>
          <div className="page-grid">
            <DataGrid<ByUnit> {...unitGrid.gridProps} rowData={byUnit} columnDefs={unitColumns} defaultColDef={GRID_DEFAULT_COL_DEF} pinnedBottomRowData={unitTotal} loading={list.isFetching} />
          </div>
        </>
      )}
      {editing && <ToolFormModal id={editing} onClose={() => setEditing(null)} />}
      {viewing && <CostAllocationFlow initial={{ mode: 'view', id: viewing }} onClose={() => setViewing(null)} />}
      {decreaseViewing && <ToolDecreaseFormModal initial={{ mode: 'view', id: decreaseViewing }} onClose={() => setDecreaseViewing(null)} />}
    </div>
  );
}
