import { useMemo, useRef, useState } from 'react';
import {
  CarOutlined,
  CheckCircleOutlined,
  FileExcelOutlined,
  InboxOutlined,
  FilterOutlined,
  ReloadOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { ColDef, GridApi, RowSelectionOptions } from 'ag-grid-community';
import { SHIPMENT_STATUS_LABELS, type ShipmentLine, type ShipmentStatus } from '@foodland/shared';
import { DataGrid, DetailGrid } from '@/shared/grid';
import { ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import {
  FilterCards,
  PeriodFilterBar,
  Tabs,
  Toolbar,
  useAppApi,
  type PeriodValue,
  type ToolbarAction,
} from '@/shared/ui';
import { ConfirmDeliveryModal } from '../components/ConfirmDeliveryModal';
import { shipmentColumns, shipmentLineColumns, type ShipmentRow } from '../config/columns';
import { useRevertDelivery, useShipments } from '../hooks/useShipments';
import { exportGrid } from '@/shared/grid/exportGrid';

const SELECTION: RowSelectionOptions = {
  mode: 'multiRow',
  selectAll: 'filtered',
  enableClickSelection: true,
};
const DEFAULT_COL_DEF: ColDef = {};
const VIEW_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const STATUSES = Object.keys(SHIPMENT_STATUS_LABELS) as ShipmentStatus[];

const initialPeriod = (): PeriodValue => {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
};

/** Giao nhận → Đơn đi: đơn bán đã giao hay chưa, ai xác nhận. */
export function ShipmentsPage() {
  const { modal, message } = useAppApi();
  const list = useShipments();
  const revert = useRevertDelivery();
  const apiRef = useRef<GridApi<ShipmentRow> | null>(null);
  const [period, setPeriod] = useState(initialPeriod);
  const [applied, setApplied] = useState(period);
  const [status, setStatus] = useState<ShipmentStatus | null>(null);
  const [selected, setSelected] = useState<ShipmentRow[]>([]);
  const [count, setCount] = useState(0);
  const [confirming, setConfirming] = useState<'ready' | 'shipping' | 'delivered' | null>(null);

  // Đơn chưa giao xong luôn hiện dù cũ đến đâu; kỳ chỉ lọc đơn đã giao.
  const inScope = useMemo(() => {
    const from = applied.from.format(ISO_DATE);
    const to = applied.to.format(ISO_DATE);
    return (list.data ?? []).filter((s) => {
      if (s.status !== 'delivered') return true;
      const day = s.deliveredAt?.slice(0, 10) ?? '';
      return day >= from && day <= to;
    });
  }, [list.data, applied]);
  const rows = useMemo<ShipmentRow[]>(
    () => (status ? inScope.filter((s) => s.status === status) : inScope),
    [inScope, status],
  );

  const cards = STATUSES.map((key) => ({
    key,
    label: SHIPMENT_STATUS_LABELS[key],
    count: inScope.filter((s) => s.status === key).length,
    ...(key === 'pending' || key === 'ready' ? { tone: 'warn' as const } : {}),
  }));

  const one = selected.length === 1 ? selected[0] : undefined;
  const every = (...statuses: ShipmentStatus[]) =>
    selected.length > 0 && selected.every((s) => statuses.includes(s.status));

  const askRevert = () => {
    if (!one) return;
    modal.confirm({
      title: `Hủy xác nhận gần nhất của đơn ${one.voucherNo}?`,
      okText: 'Hủy xác nhận',
      cancelText: 'Đóng',
      onOk: () =>
        revert.mutateAsync(one.id).catch((error: Error) => void message.error(error.message)),
    });
  };

  const actions: ToolbarAction[] = [
    {
      key: 'pick',
      label: 'Kho đã lấy hàng',
      icon: <InboxOutlined />,
      title: 'Chọn các đơn đang chờ xuất kho đã xuất đủ hàng',
      disabled: !selected.length || !selected.every((s) => s.status === 'pending' && s.issued),
      onClick: () => setConfirming('ready'),
    },
    {
      key: 'ship',
      label: 'Bắt đầu giao',
      icon: <CarOutlined />,
      title: 'Chọn các đơn đang chờ giao',
      disabled: !every('ready'),
      onClick: () => setConfirming('shipping'),
    },
    {
      key: 'deliver',
      label: 'Giao xong',
      icon: <CheckCircleOutlined />,
      title: 'Chọn các đơn đang giao hoặc chờ giao',
      disabled: !every('ready', 'shipping'),
      onClick: () => setConfirming('delivered'),
    },
    {
      key: 'revert',
      label: 'Hủy xác nhận',
      icon: <UndoOutlined />,
      disabled: !one || one.status === 'pending' || one.status === 'delivered',
      title: 'Đã giao xong thì không hủy xác nhận được',
      onClick: askRevert,
    },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, onClick: () => void list.refetch() },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng đang hiện ra file Excel',
      onClick: () => apiRef.current && exportGrid(apiRef.current, 'don-di', 'Danh sách đơn đi'),
    },
    {
      key: 'clear-filter',
      label: 'Bỏ lọc cột',
      icon: <FilterOutlined />,
      onClick: () => apiRef.current?.setFilterModel(null),
    },
  ];

  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${count}` } as ShipmentRow],
    [count],
  );

  return (
    <div className="page">
      <h1 className="page-title">Đơn đi</h1>
      <Toolbar actions={actions} />
      <FilterCards cards={cards} value={status} onChange={setStatus} />
      <PeriodFilterBar
        value={period}
        onChange={setPeriod}
        onFetch={() => {
          setApplied(period);
          void list.refetch();
        }}
        loading={list.isFetching}
      >
        <span className="filter-note">Kỳ chỉ lọc đơn đã giao; đơn chưa giao luôn hiện.</span>
      </PeriodFilterBar>
      <div className="page-grid">
        <DataGrid<ShipmentRow>
          rowData={rows}
          columnDefs={shipmentColumns}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => p.data.id}
          rowSelection={SELECTION}
          pinnedBottomRowData={totalRow}
          loading={list.isLoading}
          onGridReady={(event) => (apiRef.current = event.api)}
          onModelUpdated={(event) => setCount(event.api.getDisplayedRowCount())}
          onSelectionChanged={(event) => setSelected(event.api.getSelectedRows())}
          onRowDataUpdated={(event) => setSelected(event.api.getSelectedRows())}
          // Dòng bị bộ lọc cột ẩn đi thì bỏ chọn.
          onFilterChanged={(event) =>
            event.api.forEachNode((node) => {
              if (!node.displayed && node.isSelected()) node.setSelected(false);
            })
          }
        />
      </div>
      <Tabs
        size="small"
        className="item-info-tabs"
        tabBarExtraContent={
          <span className="stock-detail-title">
            {one ? `${one.voucherNo} - ${one.customerName}` : 'Chọn một đơn để xem chi tiết'}
          </span>
        }
        items={[
          {
            key: 'lines',
            label: 'Hàng trong đơn',
            children: (
              <div className="stock-detail-grid">
                <DetailGrid<ShipmentLine>
                  rows={one?.lines ?? []}
                  columns={shipmentLineColumns}
                  labelField="itemCode"
                  defaultColDef={VIEW_COL_DEF}
                  getRowId={(row) => row.id}
                />
              </div>
            ),
          },
        ]}
      />
      {confirming && (
        <ConfirmDeliveryModal
          ids={selected.map((s) => s.id)}
          status={confirming}
          deliverer={
            selected.every((s) => s.deliverer === selected[0]?.deliverer)
              ? (selected[0]?.deliverer ?? '')
              : ''
          }
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
