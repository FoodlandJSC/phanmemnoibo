import { useCallback, useMemo, useRef, useState } from 'react';
import {
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  MailOutlined,
  MessageOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { ColDef, GridApi, GridReadyEvent, ModelUpdatedEvent } from 'ag-grid-community';
import type { PurchaseOrderListParams, PurchaseOrderStatus, PurchaseOrderSummary } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Select, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { PurchaseOrderFormModal, type FormMode } from '../components/PurchaseOrderFormModal';
import { purchaseOrderColumns } from '../config/columns';
import { buildLineColumns } from '../config/lineColumns';
import { useDeletePurchaseOrder, usePurchaseOrder, usePurchaseOrders } from '../hooks/usePurchaseOrders';

type StatusFilter = PurchaseOrderStatus | 'all';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'pending', label: 'Chưa thực hiện' },
  { value: 'completed', label: 'Hoàn thành' },
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const LINE_COLUMNS = buildLineColumns({ editable: false });
const ROW_SELECTION = { mode: 'singleRow', checkboxes: false, enableClickSelection: true } as const;

function createInitialFilter(): PeriodValue {
  const [from, to] = getPeriodRange('thisMonth');
  return { period: 'thisMonth', from, to };
}

function toParams(filter: PeriodValue, status: StatusFilter): PurchaseOrderListParams {
  return { from: filter.from.format(ISO_DATE), to: filter.to.format(ISO_DATE), status };
}

interface FormState {
  open: boolean;
  mode: FormMode;
  id: string | null;
  nonce: number;
}

/** Danh sách Đơn mua hàng: lưới chính phía trên, chi tiết dòng hàng của đơn đang chọn phía dưới. */
export function PurchaseOrdersPage() {
  const { message, modal } = useAppApi();
  const gridApiRef = useRef<GridApi<PurchaseOrderSummary> | null>(null);

  const [filter, setFilter] = useState<PeriodValue>(createInitialFilter);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [applied, setApplied] = useState<PurchaseOrderListParams>(() => toParams(createInitialFilter(), 'all'));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stats, setStats] = useState({ count: 0, sum: 0 });
  const [formState, setFormState] = useState<FormState>({ open: false, mode: 'create', id: null, nonce: 0 });

  const list = usePurchaseOrders(applied);
  const selectedOrder = usePurchaseOrder(selectedId);
  const deleteMutation = useDeletePurchaseOrder();

  const openForm = useCallback((mode: FormMode, id: string | null = null) => {
    setFormState((prev) => ({ open: true, mode, id, nonce: prev.nonce + 1 }));
  }, []);
  const closeForm = useCallback(() => setFormState((prev) => ({ ...prev, open: false })), []);

  const openCreate = useCallback(() => openForm('create'), [openForm]);
  useHotkey('f9', openCreate, !formState.open);

  const handleFetch = () => {
    const next = toParams(filter, status);
    if (JSON.stringify(next) === JSON.stringify(applied)) {
      void list.refetch();
    } else {
      setApplied(next);
    }
  };

  const handleDelete = () => {
    if (!selectedId) return;
    const row = list.data?.find((o) => o.id === selectedId);
    modal.confirm({
      title: 'Xóa đơn mua hàng',
      content: `Bạn có chắc muốn xóa đơn hàng ${row?.orderNo ?? ''} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await deleteMutation.mutateAsync(selectedId);
          setSelectedId(null);
          message.success('Đã xóa đơn mua hàng.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được đơn hàng.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = gridApiRef.current;
    if (!api) return;
    downloadCsv('don-mua-hang', api.getDataAsCsv() ?? '');
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');

  const hasSelection = selectedId !== null;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: !hasSelection, onClick: () => openForm('view', selectedId) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: !hasSelection, onClick: () => openForm('edit', selectedId) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: !hasSelection, onClick: handleDelete },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: handleExport },
    { key: 'email', label: 'Gửi email', icon: <MailOutlined />, disabled: !hasSelection, onClick: notReady },
    { key: 'zalo', label: 'Gửi Zalo', icon: <MessageOutlined />, disabled: !hasSelection, onClick: notReady },
    {
      key: 'clear-filter',
      label: 'Bỏ lọc cột',
      icon: <FilterOutlined />,
      onClick: () => gridApiRef.current?.setFilterModel(null),
    },
  ];

  const handleGridReady = (event: GridReadyEvent<PurchaseOrderSummary>) => {
    gridApiRef.current = event.api;
  };

  const updateStats = useCallback((event: ModelUpdatedEvent<PurchaseOrderSummary>) => {
    let count = 0;
    let sum = 0;
    event.api.forEachNodeAfterFilter((node) => {
      count += 1;
      sum += node.data?.totalAmount ?? 0;
    });
    setStats((prev) => (prev.count === count && prev.sum === sum ? prev : { count, sum }));
  }, []);

  const handleSelectionChanged = useCallback(() => {
    const row = gridApiRef.current?.getSelectedRows()[0];
    setSelectedId(row ? row.id : null);
  }, []);

  const detailLines = useMemo(() => (selectedId ? selectedOrder.data?.lines ?? [] : []), [selectedId, selectedOrder.data]);

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={filter} onChange={setFilter} onFetch={handleFetch} loading={list.isFetching}>
        <label>Tình trạng</label>
        <Select size="small" style={{ width: 150 }} value={status} options={STATUS_OPTIONS} onChange={setStatus} />
      </PeriodFilterBar>

      <div className="page-grid">
        <DataGrid<PurchaseOrderSummary>
          rowData={list.data ?? []}
          columnDefs={purchaseOrderColumns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          getRowId={(params) => params.data.id}
          rowSelection={ROW_SELECTION}
          loading={list.isFetching}
          onGridReady={handleGridReady}
          onModelUpdated={updateStats}
          onSelectionChanged={handleSelectionChanged}
          onRowDoubleClicked={(event) => event.data && openForm('edit', event.data.id)}
        />
      </div>

      <div className="grid-footer">
        <span>
          Số dòng: <b>{fmtNumber(stats.count)}</b>
        </span>
        <span>
          Tổng giá trị đơn hàng: <b>{fmtNumber(stats.sum)}</b>
        </span>
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid
          rowData={detailLines}
          columnDefs={LINE_COLUMNS}
          defaultColDef={DETAIL_DEFAULT_COL_DEF}
          getRowId={(params) => params.data.id}
          loading={selectedId !== null && selectedOrder.isFetching}
        />
      </div>

      {formState.open && (
        <PurchaseOrderFormModal
          key={formState.nonce}
          mode={formState.mode}
          id={formState.id}
          onClose={closeForm}
        />
      )}
    </div>
  );
}
