import { useMemo, useRef, useState } from 'react';
import { EyeOutlined, FileExcelOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColDef, GridApi, GridReadyEvent, RowSelectionOptions } from 'ag-grid-community';
import { useSearchParams } from 'react-router-dom';
import { comparisonRange, ITEM_BCG_ORDER, type BreakdownRow, type CustomerStat, type CustomerStatus, type ItemBcg, type ItemStat, SalesAnalyticsParams } from '@foodland/shared';
import { DetailGrid } from '@/shared/grid';
import { FilterCards, Radio, Toolbar, type ToolbarAction } from '@/shared/ui';
import { BcgTiles } from '../components/BcgTiles';
import { AnalyticsFilterBar } from '../components/AnalyticsFilterBar';
import { CustomerHistoryModal } from '../components/CustomerHistoryModal';
import { DrillModal, type DrillTab } from '../components/DrillModal';
import { MethodModal } from '../components/MethodModal';
import { useOrderViewer } from '../components/OrderViewer';
import { OverviewTab } from '../components/OverviewTab';
import { bcgColumns, breakdownColumns, customerColumns, itemColumns, STATUS_LABELS, withoutProfit } from '../config/columns';
import { useAnalyticsFilters } from '../hooks/useAnalyticsFilters';
import { useCanSeeProfit } from '../hooks/useCanSeeProfit';
import { useBreakdown, useCustomerStats, useItemStats, useSalesOverview } from '../hooks/useSalesStats';
import { fmtDate } from '@/shared/lib/format';
import { exportGrid } from '@/shared/grid/exportGrid';

type TabKey = 'overview' | 'items' | 'bcg' | 'customers' | 'regions' | 'channels';

const TABS = [
  { value: 'overview', label: 'Tổng quan' },
  { value: 'items', label: 'Mặt hàng' },
  { value: 'bcg', label: 'Phân loại hàng' },
  { value: 'customers', label: 'Khách hàng' },
  { value: 'regions', label: 'Vùng miền' },
  { value: 'channels', label: 'Kênh khách hàng' },
];
const FILE_NAMES: Record<TabKey, string> = { overview: 'tong-quan', items: 'mat-hang', bcg: 'phan-loai-hang', customers: 'khach-hang', regions: 'vung-mien', channels: 'kenh-khach-hang' };

const SHEET_TITLES: Record<TabKey, string> = { overview: 'Tổng quan', items: 'Thống kê mặt hàng', bcg: 'Phân loại hàng theo lợi nhuận', customers: 'Thống kê khách hàng', regions: 'Thống kê vùng miền', channels: 'Thống kê kênh khách hàng' };

const SELECTION: RowSelectionOptions = { mode: 'singleRow', checkboxes: false, enableClickSelection: true };
const COL_DEF: ColDef = {};
const STATUSES: CustomerStatus[] = ['new', 'lost'];
const SORTS = [
  { value: 'revenue', label: 'Nhiều tiền nhất' },
  { value: 'orders', label: 'Mua nhiều lần nhất' },
  { value: 'change', label: 'Tăng nhiều nhất' },
  { value: 'daysSince', label: 'Lâu chưa mua nhất' },
];
const itemId = (row: ItemStat) => row.itemId;
const customerId = (row: CustomerStat) => row.customerId;
const breakdownKey = (row: BreakdownRow) => row.key;

interface Drill {
  title: string;
  params: SalesAnalyticsParams;
  tabs: DrillTab[];
}

/** Bàn làm việc → Thống kê bán hàng, cho marketing và thị trường (yêu cầu mới 09/12/2026). */
export function SalesStatsPage() {
  const { period, setPeriod, fetch, params, filters, setFilters } = useAnalyticsFilters();
  // Bàn làm việc mở thẳng vào đúng tab: `?tab=items|bcg|...`, riêng tab bcg có thể kèm `&loai=star|cow|question|dog`.
  const [search] = useSearchParams();
  const [tab, setTab] = useState<TabKey>(() => (TABS.find((t) => t.value === search.get('tab'))?.value as TabKey | undefined) ?? 'overview');
  const [status, setStatus] = useState<CustomerStatus | null>(null);
  const [bcg, setBcg] = useState<ItemBcg | null>(() => ITEM_BCG_ORDER.find((k) => k === search.get('loai')) ?? null);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerStat | null>(null);
  const [history, setHistory] = useState<CustomerStat | null>(null);
  const [picked, setPicked] = useState<ItemStat | BreakdownRow | null>(null);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [showMethod, setShowMethod] = useState(false);
  const { openOrder, viewer } = useOrderViewer();
  const apiRef = useRef<GridApi | null>(null);

  const overview = useSalesOverview(params);
  const items = useItemStats(params);
  const customers = useCustomerStats(params);
  const regions = useBreakdown(params, 'region');
  const channels = useBreakdown(params, 'channel');

  const totalRevenue = overview.data?.current.revenue ?? 0;
  const itemRevenue = useMemo(() => (items.data ?? []).reduce((sum, i) => sum + i.revenue, 0), [items.data]);
  const prevItemRevenue = useMemo(() => (items.data ?? []).reduce((sum, i) => sum + i.prevRevenue, 0), [items.data]);
  const canSeeProfit = useCanSeeProfit();
  const itemCols = useMemo(() => withoutProfit(itemColumns(itemRevenue, prevItemRevenue), canSeeProfit), [itemRevenue, prevItemRevenue, canSeeProfit]);
  const bcgCols = useMemo(() => withoutProfit(bcgColumns, canSeeProfit), [canSeeProfit]);
  const classified = useMemo(() => (items.data ?? []).filter((i) => i.bcg !== null), [items.data]);
  // Xếp theo loại (sản phẩm lãi cao trước), trong loại thì lợi nhuận lớn trước.
  const bcgRows = useMemo(
    () =>
      [...(bcg ? classified.filter((i) => i.bcg === bcg) : classified)].sort(
        (a, b) => ITEM_BCG_ORDER.indexOf(a.bcg as ItemBcg) - ITEM_BCG_ORDER.indexOf(b.bcg as ItemBcg) || (b.profit ?? 0) - (a.profit ?? 0),
      ),
    [classified, bcg],
  );
  const customerCols = useMemo(() => withoutProfit(customerColumns, canSeeProfit), [canSeeProfit]);
  const regionCols = useMemo(() => withoutProfit(breakdownColumns('Vùng miền', totalRevenue), canSeeProfit), [totalRevenue, canSeeProfit]);
  const channelCols = useMemo(() => withoutProfit(breakdownColumns('Kênh khách hàng (nhóm KH)', totalRevenue), canSeeProfit), [totalRevenue, canSeeProfit]);
  const customerRows = useMemo(() => (status ? (customers.data ?? []).filter((c) => c.status === status) : (customers.data ?? [])), [customers.data, status]);

  const onGridReady = (event: GridReadyEvent) => {
    apiRef.current = event.api;
  };
  const sortBy = (colId: string) => apiRef.current?.applyColumnState({ state: [{ colId, sort: 'desc' }], defaultState: { sort: null } });

  const changeTab = (next: TabKey) => {
    setTab(next);
    setPicked(null);
  };

  /** Mở danh sách phía sau một dòng: mặt hàng (đơn, khách), vùng miền hoặc kênh (khách, đơn, mặt hàng). */
  const openDrill = (row: ItemStat | BreakdownRow) => {
    if ('itemId' in row) {
      setDrill({ title: `Mặt hàng: ${row.code} - ${row.name}`, params: { ...params, itemId: row.itemId }, tabs: ['orders', 'customers'] });
    } else if (tab === 'regions') {
      setDrill({ title: `Vùng miền: ${row.label}`, params: { ...params, region: row.key }, tabs: ['customers', 'orders', 'items'] });
    } else {
      setDrill({ title: `Kênh khách hàng: ${row.label}`, params: { ...params, groupCodeExact: row.groupCode }, tabs: ['customers', 'orders', 'items'] });
    }
  };
  const canDrill = tab === 'items' || tab === 'bcg' || tab === 'regions' || tab === 'channels';
  const pick = (row: ItemStat | BreakdownRow | undefined) => setPicked(row ?? null);

  const openCustomers = (next: CustomerStatus) => {
    setStatus(next);
    setTab('customers');
  };

  const loading = overview.isFetching || items.isFetching || customers.isFetching;
  const actions: ToolbarAction[] = [
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại', onClick: fetch },
    {
      key: 'view',
      label: tab === 'customers' ? 'Hàng hóa đã mua' : 'Xem chi tiết',
      icon: <EyeOutlined />,
      title: tab === 'customers' ? 'Xem khách đã mua những gì (hoặc bấm đúp dòng)' : 'Xem danh sách khách, đơn, mặt hàng của dòng đang chọn (hoặc bấm đúp dòng)',
      disabled: tab === 'customers' ? !selectedCustomer : !canDrill || !picked,
      onClick: () => (tab === 'customers' ? setHistory(selectedCustomer) : picked && openDrill(picked)),
    },
    { key: 'method', label: 'Cách tính', icon: <QuestionCircleOutlined />, title: 'Kỳ so sánh, cách tính doanh thu, khách mới, khách mất', onClick: () => setShowMethod(true) },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng đang hiện ra file Excel',
      disabled: tab === 'overview',
      onClick: () => { if (apiRef.current) exportGrid(apiRef.current, FILE_NAMES[tab], SHEET_TITLES[tab]); },
    },
  ];

  const cards = STATUSES.map((key) => ({
    key,
    label: STATUS_LABELS[key],
    count: (customers.data ?? []).filter((c) => c.status === key).length,
    ...(key === 'lost' ? { tone: 'danger' as const } : {}),
  }));

  return (
    <div className="page">
      <h1 className="page-title">Thống kê bán hàng</h1>
      <Toolbar actions={actions} />
      <AnalyticsFilterBar period={period} onPeriodChange={setPeriod} onFetch={fetch} loading={loading} filters={filters} onFiltersChange={setFilters} params={params} />
      <div className="filter-bar analytics-tabs">
        <Radio.Group size="small" optionType="button" buttonStyle="solid" options={TABS} value={tab} onChange={(e) => changeTab(e.target.value as TabKey)} />
        {tab === 'customers' && (
          <>
            <label>Sắp xếp</label>
            <Radio.Group size="small" optionType="button" options={SORTS} onChange={(e) => sortBy(e.target.value as string)} />
          </>
        )}
      </div>

      {tab === 'overview' && <OverviewTab params={params} overview={overview.data} onOpenCustomers={openCustomers} />}
      {tab === 'items' && (
        <div className="page-grid">
          <DetailGrid<ItemStat>
            rows={items.data ?? []}
            columns={itemCols}
            labelField="code"
            sumFields={['revenue', 'prevRevenue', 'profit']}
            defaultColDef={COL_DEF}
            getRowId={itemId}
            rowSelection={SELECTION}
            onGridReady={onGridReady}
            onSelectionChanged={(e) => pick(e.api.getSelectedRows()[0] as ItemStat | undefined)}
            onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && openDrill(e.data)}
            loading={items.isFetching}
          />
        </div>
      )}
      {tab === 'bcg' && (
        <>
          <p className="bcg-note">
            Theo <b>lợi nhuận</b> của từng mặt hàng: <b>{fmtDate(params.from)} - {fmtDate(params.to)}</b> so với{' '}
            <b>{comparisonRange(params.from, params.to, params.compare).map((d) => fmtDate(d)).join(' - ')}</b>. Lãi cao là 20% mặt hàng lãi lớn nhất kỳ; tăng là lãi hơn kỳ so sánh. Chọn một loại để lọc.
          </p>
          <BcgTiles items={classified} value={bcg} onChange={setBcg} canSeeProfit={canSeeProfit} />
          <div className="page-grid">
            <DetailGrid<ItemStat>
              rows={bcgRows}
              columns={bcgCols}
              labelField="code"
              sumFields={['revenue', 'cost', 'profit', 'prevRevenue', 'prevCost', 'prevProfit', 'uncostedRevenue']}
              defaultColDef={COL_DEF}
              getRowId={itemId}
              rowSelection={SELECTION}
              onGridReady={onGridReady}
              onSelectionChanged={(e) => pick(e.api.getSelectedRows()[0] as ItemStat | undefined)}
              onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && openDrill(e.data)}
              loading={items.isFetching}
            />
          </div>
        </>
      )}
      {tab === 'customers' && (
        <>
          <FilterCards cards={cards} value={status} onChange={setStatus} />
          <div className="page-grid">
            <DetailGrid<CustomerStat>
              rows={customerRows}
              columns={customerCols}
              labelField="code"
              sumFields={['orders', 'quantity', 'revenue', 'prevRevenue', 'profit']}
              defaultColDef={COL_DEF}
              getRowId={customerId}
              rowSelection={SELECTION}
              onGridReady={onGridReady}
              onSelectionChanged={(e) => setSelectedCustomer((e.api.getSelectedRows()[0] as CustomerStat | undefined) ?? null)}
              onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && setHistory(e.data)}
              loading={customers.isFetching}
            />
          </div>
        </>
      )}
      {tab === 'regions' && (
        <div className="page-grid">
          <DetailGrid<BreakdownRow>
            rows={regions.data ?? []}
            columns={regionCols}
            labelField="label"
            sumFields={['quantity', 'revenue', 'prevRevenue', 'profit']}
            defaultColDef={COL_DEF}
            getRowId={breakdownKey}
            rowSelection={SELECTION}
            onGridReady={onGridReady}
            onSelectionChanged={(e) => pick(e.api.getSelectedRows()[0] as BreakdownRow | undefined)}
            onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && openDrill(e.data)}
            loading={regions.isFetching}
          />
        </div>
      )}
      {tab === 'channels' && (
        <div className="page-grid">
          <DetailGrid<BreakdownRow>
            rows={channels.data ?? []}
            columns={channelCols}
            labelField="label"
            sumFields={['quantity', 'revenue', 'prevRevenue', 'profit']}
            defaultColDef={COL_DEF}
            getRowId={breakdownKey}
            rowSelection={SELECTION}
            onGridReady={onGridReady}
            onSelectionChanged={(e) => pick(e.api.getSelectedRows()[0] as BreakdownRow | undefined)}
            onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && openDrill(e.data)}
            loading={channels.isFetching}
          />
        </div>
      )}

      {drill && <DrillModal title={drill.title} params={drill.params} tabs={drill.tabs} onOpenCustomer={setHistory} onOpenOrder={openOrder} onClose={() => setDrill(null)} />}
      {showMethod && <MethodModal params={params} onClose={() => setShowMethod(false)} />}
      {viewer}
      {history && <CustomerHistoryModal customerId={history.customerId} customerName={history.name} from={params.from} to={params.to} onClose={() => setHistory(null)} />}
    </div>
  );
}
