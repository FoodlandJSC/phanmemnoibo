import { useCallback, useMemo, useState } from 'react';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  MailOutlined,
  MessageOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  PURCHASE_ORDER_STATUS_LABEL,
  type PurchaseOrderListParams,
  type PurchaseOrderStatus,
} from '@foodland/shared';
import { DataGrid, useListGrid, withCreator } from '@/shared/grid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange } from '@/shared/lib/period';
import { PeriodFilterBar, Select, Toolbar, useAppApi, type PeriodValue, type ToolbarAction } from '@/shared/ui';
import { useReadOnly } from '@/shared/auth/access';
import { PurchaseOrderFormModal, type FormMode } from '../components/PurchaseOrderFormModal';
import { purchaseOrderColumns, type PurchaseOrderGridRow } from '../config/columns';
import { buildLineColumns, buildLineTotalRow } from '../config/lineColumns';
import { useDeletePurchaseOrder, usePurchaseOrder, usePurchaseOrders } from '../hooks/usePurchaseOrders';
import { exportGrid } from '@/shared/grid/exportGrid';

type StatusFilter = PurchaseOrderStatus | 'all';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  ...(Object.keys(PURCHASE_ORDER_STATUS_LABEL) as PurchaseOrderStatus[]).map((value) => ({
    value,
    label: PURCHASE_ORDER_STATUS_LABEL[value],
  })),
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false };
const LINE_COLUMNS = buildLineColumns({ editable: false });
const sumAmount = (row: PurchaseOrderGridRow) => row.totalAmount;

function createInitialFilter(): PeriodValue {
  const [from, to] = getPeriodRange('monthToDate');
  return { period: 'monthToDate', from, to };
}

function toParams(filter: PeriodValue, status: StatusFilter): PurchaseOrderListParams {
  return { from: filter.from.format(ISO_DATE), to: filter.to.format(ISO_DATE), status };
}

interface FormState {
  open: boolean;
  mode: FormMode;
  id: string | null;
  nonce: number;
  siblingIds: string[];
}

/** Danh sách Đơn mua hàng: lưới chính phía trên, chi tiết dòng hàng của đơn đang chọn phía dưới. */
export function PurchaseOrdersPage() {
  const { message, modal } = useAppApi();
  const { apiRef, selectedId, setSelectedId, stats, visibleIds, gridProps } =
    useListGrid<PurchaseOrderGridRow>(sumAmount);

  const [filter, setFilter] = useState<PeriodValue>(createInitialFilter);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [applied, setApplied] = useState<PurchaseOrderListParams>(() => toParams(createInitialFilter(), 'all'));
  const [formState, setFormState] = useState<FormState>({
    open: false,
    mode: 'create',
    id: null,
    nonce: 0,
    siblingIds: [],
  });

  const list = usePurchaseOrders(applied);
  const selectedOrder = usePurchaseOrder(selectedId);
  const deleteMutation = useDeletePurchaseOrder();

  const readOnly = useReadOnly();
  const openForm = useCallback((mode: FormMode, id: string | null = null) => {
    // Thứ tự đang hiển thị trên lưới, cho nút Trước/Sau trong form.
    const siblingIds = visibleIds();
    setFormState((prev) => ({ open: true, mode, id, nonce: prev.nonce + 1, siblingIds }));
  }, [visibleIds]);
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
    const api = apiRef.current;
    if (!api) return;
    exportGrid(api, 'don-mua-hang', 'Danh sách đơn mua hàng');
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');

  const hasSelection = selectedId !== null;
  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'view', label: 'Chi tiết', icon: <EyeOutlined />, disabled: !hasSelection, onClick: () => openForm('view', selectedId) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: !hasSelection, onClick: () => openForm('edit', selectedId) },
    { key: 'duplicate', label: 'Nhân bản', icon: <CopyOutlined />, disabled: !hasSelection, onClick: () => openForm('create', selectedId) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: !hasSelection, onClick: handleDelete },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'email', label: 'Gửi email', icon: <MailOutlined />, disabled: !hasSelection, onClick: notReady },
    { key: 'zalo', label: 'Gửi Zalo', icon: <MessageOutlined />, disabled: !hasSelection, onClick: notReady },
    {
      key: 'clear-filter',
      label: 'Bỏ lọc cột',
      icon: <FilterOutlined />,
      onClick: () => apiRef.current?.setFilterModel(null),
    },
  ];

  const detailLines = useMemo(() => (selectedId ? selectedOrder.data?.lines ?? [] : []), [selectedId, selectedOrder.data]);
  const detailTotalRow = useMemo(() => [buildLineTotalRow(detailLines)], [detailLines]);
  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, totalAmount: stats.sum } as PurchaseOrderGridRow],
    [stats],
  );

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <PeriodFilterBar value={filter} onChange={setFilter} onFetch={handleFetch} loading={list.isFetching}>
        <label>Tình trạng</label>
        <Select size="small" style={{ width: 150 }} value={status} options={STATUS_OPTIONS} onChange={setStatus} />
      </PeriodFilterBar>

      <div className="page-grid">
        <DataGrid<PurchaseOrderGridRow>
          {...gridProps}
          rowData={list.data ?? []}
          columnDefs={withCreator(purchaseOrderColumns)}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && openForm(readOnly ? 'view' : 'edit', event.data.id)}
        />
      </div>

      <div className="page-detail-tab">Chi tiết</div>
      <div className="page-detail">
        <DataGrid
          rowData={detailLines}
          columnDefs={LINE_COLUMNS}
          defaultColDef={DETAIL_DEFAULT_COL_DEF}
          pinnedBottomRowData={detailTotalRow}
          getRowId={(params) => params.data.id}
          loading={selectedId !== null && selectedOrder.isFetching}
        />
      </div>

      {formState.open && (
        <PurchaseOrderFormModal
          formKey={formState.nonce}
          mode={formState.mode}
          id={formState.id}
          siblingIds={formState.siblingIds}
          onOpen={openForm}
          onClose={closeForm}
        />
      )}
    </div>
  );
}
