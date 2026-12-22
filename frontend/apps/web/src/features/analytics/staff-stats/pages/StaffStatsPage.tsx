import { useMemo, useRef, useState } from 'react';
import { DownloadOutlined, FileExcelOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColDef, GridApi, GridReadyEvent, RowSelectionOptions } from 'ag-grid-community';
import { COMPARE_LABELS, type CustomerStat, type ItemStat, type OrderStat, type SalesAnalyticsParams, type StaffStat } from '@foodland/shared';
import {
  AnalyticsFilterBar,
  CustomerHistoryModal,
  customerColumns,
  deltaOf,
  DrillModal,
  itemColumns,
  KpiCard,
  MethodModal,
  orderColumns,
  percentText,
  staffColumns,
  useAnalyticsFilters,
  useOrderViewer,
  useSalesDetail,
  useSalesOverview,
  useStaffStats,
} from '@/features/analytics/sales-stats';
import { TrendBars } from '@/shared/charts';
import { DetailGrid } from '@/shared/grid';
import { fmtNumber } from '@/shared/lib/format';
import { Tabs, Toolbar, type ToolbarAction } from '@/shared/ui';
import { customerChangeColumns } from '../config/columns';
import { exportGrid } from '@/shared/grid/exportGrid';

const SELECTION: RowSelectionOptions = { mode: 'singleRow', checkboxes: false, enableClickSelection: true };
const COL_DEF: ColDef = {};
const NONE: never[] = [];
const staffId = (row: StaffStat) => row.salesPersonId;
const customerId = (row: CustomerStat) => row.customerId;
const itemId = (row: ItemStat) => row.itemId;
const orderId = (row: OrderStat) => row.voucherId;
const TREND_UNIT = { day: 'ngày', week: 'tuần', month: 'tháng' } as const;

/**
 * Bàn làm việc → Nhân viên bán hàng, chỉ ban giám đốc xem (marketing và thị trường không xem). Hàng trên là
 * so sánh các nhân viên; chọn một nhân viên thì phần dưới và các ô số liệu hiện riêng người đó.
 */
export function StaffStatsPage() {
  const { period, setPeriod, fetch, params, filters, setFilters } = useAnalyticsFilters();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<CustomerStat | null>(null);
  const [itemDrill, setItemDrill] = useState<{ title: string; params: SalesAnalyticsParams } | null>(null);
  const [showMethod, setShowMethod] = useState(false);
  const { openOrder, viewer } = useOrderViewer();
  const apiRef = useRef<GridApi | null>(null);
  // Lưới của từng tab chi tiết, để xuất danh sách của tab đang mở.
  const tabApis = useRef<Record<string, GridApi>>({});
  const [activeTab, setActiveTab] = useState('assigned');

  const staff = useStaffStats(params);
  const staffParams = useMemo(() => (selectedId ? { ...params, salesPersonId: selectedId } : params), [params, selectedId]);
  const detail = useSalesDetail(staffParams, { includeAssigned: true, enabled: selectedId !== null });
  const overview = useSalesOverview(staffParams);
  const against = COMPARE_LABELS[params.compare ?? 'previous'];
  const selected = staff.data?.find((s) => s.salesPersonId === selectedId);

  const customers = detail.data?.customers ?? NONE;
  const assigned = useMemo(() => customers.filter((c) => c.assigned), [customers]);
  const bought = useMemo(() => customers.filter((c) => c.orders > 0), [customers]);
  const newOnes = useMemo(() => customers.filter((c) => c.status === 'new'), [customers]);
  // Khách trong danh sách phụ trách không mua gì trong kỳ.
  const notBought = useMemo(() => assigned.filter((c) => c.status === 'lost' || c.status === 'idle' || c.status === 'never'), [assigned]);
  const itemRevenue = (detail.data?.items ?? NONE).reduce((sum, i) => sum + i.revenue, 0);
  const prevItemRevenue = (detail.data?.items ?? NONE).reduce((sum, i) => sum + i.prevRevenue, 0);
  const itemCols = useMemo(() => itemColumns(itemRevenue, prevItemRevenue), [itemRevenue, prevItemRevenue]);

  const onGridReady = (event: GridReadyEvent) => {
    apiRef.current = event.api;
  };
  const actions: ToolbarAction[] = [
    { key: 'method', label: 'Cách tính', icon: <QuestionCircleOutlined />, title: 'Kỳ so sánh, cách tính doanh thu, khách mới, khách mất', onClick: () => setShowMethod(true) },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại', onClick: fetch },
    {
      key: 'exportList',
      label: 'Xuất danh sách',
      icon: <DownloadOutlined />,
      title: 'Xuất danh sách của tab đang mở (khách phụ trách, khách mới, khách không mua...) ra file Excel, theo kỳ đã chọn',
      disabled: !selected,
      onClick: () => {
        const grid = tabApis.current[activeTab];
        if (grid && selected) exportGrid(grid, `${selected.code}-${activeTab}`, `Chi tiết nhân viên bán hàng ${selected.name}`);
      },
    },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng nhân viên bán hàng ra file Excel',
      onClick: () => { const grid = apiRef.current; if (grid) exportGrid(grid, 'nhan-vien-ban-hang', 'Nhân viên bán hàng'); },
    },
  ];

  const current = overview.data?.current;
  const previous = overview.data?.previous;
  const revenueDelta = current && previous ? deltaOf(current.revenue, previous.revenue, against.toLowerCase()) : null;
  const margin = current && current.profit !== null && current.revenue > 0 ? percentText((current.profit / current.revenue) * 100) : '';

  const customerGrid = (key: string, rows: CustomerStat[], columns: ColDef<CustomerStat>[] = customerColumns, sums: (keyof CustomerStat & string)[] = ['orders', 'quantity', 'revenue', 'prevRevenue']) => (
    <div className="staff-detail-grid">
      <DetailGrid<CustomerStat>
        rows={rows}
        columns={columns}
        labelField="code"
        sumFields={sums}
        defaultColDef={COL_DEF}
        getRowId={customerId}
        onGridReady={(e) => {
          tabApis.current[key] = e.api;
        }}
        onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && setHistory(e.data)}
      />
    </div>
  );

  return (
    <div className="page">
      <h1 className="page-title">Nhân viên bán hàng</h1>
      <Toolbar actions={actions} />
      <AnalyticsFilterBar period={period} onPeriodChange={setPeriod} onFetch={fetch} loading={staff.isFetching} filters={filters} onFiltersChange={setFilters} params={params} />

      <div className="stock-cards">
        <KpiCard label={selected ? `Doanh thu: ${selected.name}` : 'Doanh thu (tất cả nhân viên)'} value={fmtNumber(current?.revenue ?? 0)} note={revenueDelta?.text} tone={revenueDelta?.tone} />
        <KpiCard label="Lợi nhuận" value={current?.profit === null || current === undefined ? '' : fmtNumber(current.profit)} note={margin ? `Lãi ${margin} trên doanh thu` : 'Chưa có giá nhập'} />
        <KpiCard label="Số đơn" value={fmtNumber(current?.orders ?? 0)} note={`${against}: ${fmtNumber(previous?.orders ?? 0)}`} />
        <KpiCard label="Số khách mua" value={fmtNumber(current?.customers ?? 0)} note={`${against}: ${fmtNumber(previous?.customers ?? 0)}`} />
        <KpiCard label="Khách phụ trách" value={fmtNumber(selected ? selected.assignedCustomers : (staff.data ?? NONE).reduce((sum, s2) => sum + s2.assignedCustomers, 0))} note="Khách giao cho nhân viên" />
        <KpiCard label="Khách mới" value={overview.data?.newCustomers ?? 0} note="Mới thêm vào danh sách phụ trách trong kỳ" />
        <KpiCard label="Khách không mua" value={overview.data?.inactiveCustomers ?? 0} note={`Mất ${fmtNumber(overview.data?.lostRevenue ?? 0)} doanh thu của ${against.toLowerCase()}`} tone={overview.data?.inactiveCustomers ? 'down' : undefined} />
      </div>

      <div className="page-grid">
        <DetailGrid<StaffStat>
          rows={staff.data ?? NONE}
          columns={staffColumns}
          labelField="code"
          sumFields={['revenue', 'prevRevenue', 'profit', 'orders', 'assignedCustomers', 'newCustomers', 'inactiveCustomers', 'lostRevenue']}
          defaultColDef={COL_DEF}
          getRowId={staffId}
          rowSelection={SELECTION}
          onGridReady={onGridReady}
          onSelectionChanged={(e) => setSelectedId((e.api.getSelectedRows()[0] as StaffStat | undefined)?.salesPersonId ?? null)}
          loading={staff.isFetching}
        />
      </div>

      <div className="staff-detail">
        <Tabs
          size="small"
          className="item-info-tabs"
          activeKey={activeTab}
          onChange={setActiveTab}
          tabBarExtraContent={<span className="stock-detail-title">{selected ? `${selected.code} - ${selected.name}` : 'Chọn một nhân viên để xem chi tiết'}</span>}
          items={[
            { key: 'assigned', label: `Khách phụ trách (${assigned.length})`, children: customerGrid('assigned', assigned) },
            { key: 'customers', label: `Khách mua trong kỳ (${bought.length})`, children: customerGrid('customers', bought) },
            { key: 'new', label: `Khách mới (${newOnes.length})`, children: customerGrid('new', newOnes) },
            { key: 'notBought', label: `Khách không mua (${notBought.length})`, children: customerGrid('notBought', notBought, customerColumns, ['prevRevenue']) },
            {
              key: 'items',
              label: 'Hàng hóa đã bán',
              children: (
                <div className="staff-detail-grid">
                  <DetailGrid<ItemStat>
                    rows={detail.data?.items ?? NONE}
                    columns={itemCols}
                    labelField="code"
                    sumFields={['revenue', 'prevRevenue']}
                    defaultColDef={COL_DEF}
                    getRowId={itemId}
                    onGridReady={(e) => {
                      tabApis.current.items = e.api;
                    }}
                    onRowDoubleClicked={(e) =>
                      e.data && !e.node.rowPinned && selected && setItemDrill({ title: `${selected.name} bán ${e.data.code} - ${e.data.name}`, params: { ...staffParams, itemId: e.data.itemId } })
                    }
                  />
                </div>
              ),
            },
            { key: 'change', label: 'Tăng giảm DT', children: customerGrid('change', customers, customerChangeColumns) },
            {
              key: 'orders',
              label: `Đơn bán (${detail.data?.orders.length ?? 0})`,
              children: (
                <div className="staff-detail-grid">
                  <DetailGrid<OrderStat>
                    rows={detail.data?.orders ?? NONE}
                    columns={orderColumns}
                    labelField="number"
                    sumFields={['quantity', 'revenue', 'profit']}
                    defaultColDef={COL_DEF}
                    getRowId={orderId}
                    onGridReady={(e) => {
                      tabApis.current.orders = e.api;
                    }}
                    onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && openOrder(e.data)}
                  />
                </div>
              ),
            },
            {
              key: 'trend',
              label: 'Theo thời gian',
              children: (
                <div className="staff-detail-chart">
                  {overview.data && (
                    <>
                      <p className="analytics-note">Doanh thu theo {TREND_UNIT[overview.data.trendUnit]}{selected ? ` của ${selected.name}` : ' của tất cả nhân viên'}</p>
                      <TrendBars points={overview.data.trend.map((t) => ({ key: t.key, label: t.label, value: t.revenue }))} format={fmtNumber} height={120} />
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      {itemDrill && <DrillModal title={itemDrill.title} params={itemDrill.params} tabs={['orders', 'customers']} onOpenCustomer={setHistory} onOpenOrder={openOrder} onClose={() => setItemDrill(null)} />}
      {showMethod && <MethodModal params={params} onClose={() => setShowMethod(false)} />}
      {viewer}
      {history && <CustomerHistoryModal customerId={history.customerId} customerName={history.name} from={params.from} to={params.to} onClose={() => setHistory(null)} />}
    </div>
  );
}
