import { useCallback, useMemo, useState } from 'react';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileExcelOutlined,
  FilterOutlined,
  FormOutlined,
  ImportOutlined,
  MessageOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColDef, ModelUpdatedEvent } from 'ag-grid-community';
import { buildGroupTree, codesInGroup, flattenGroupTree, type ItemRow } from '@foodland/shared';
import { useItemCategories } from '@/features/catalog/item-categories';
import { DataGrid, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { Select, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { ItemFormModal, type ItemFormMode } from '../components/ItemFormModal';
import { ItemInfoPanel } from '../components/ItemInfoPanel';
import { buildItemColumns, type ItemGridRow } from '../config/columns';
import { toInput } from '../config/toInput';
import { useDeleteItem, useItems, useSaveItem } from '../hooks/useItems';
import { exportGrid } from '@/shared/grid/exportGrid';
import { ImportExcelModal } from '@/shared/import';

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Danh mục Vật tư hàng hóa. */
export function ItemsPage() {
  const { message, modal } = useAppApi();
  const list = useItems();
  const categories = useItemCategories();
  const remove = useDeleteItem();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<ItemGridRow>();

  const [categoryCode, setCategoryCode] = useState<string | null>(null);
  const [totals, setTotals] = useState({ quantity: 0, value: 0 });
  const [form, setForm] = useState<{ mode: ItemFormMode; source?: ItemRow } | null>(null);

  const categoryOptions = useMemo(
    () => flattenGroupTree(buildGroupTree(categories.data ?? [])).map((c) => ({ value: c.code, label: c.name })),
    [categories.data],
  );
  const rows = useMemo(() => {
    const all = list.data ?? [];
    if (!categoryCode) return all;
    const codes = codesInGroup(categories.data ?? [], categoryCode);
    return all.filter((item) => item.categoryCodes.some((code) => codes.has(code)));
  }, [list.data, categories.data, categoryCode]);
  const selected = useMemo(() => list.data?.find((i) => i.id === selectedId), [list.data, selectedId]);

  const formatCategories = useCallback(
    (codes: string[]) => codes.map((code) => categories.data?.find((c) => c.code === code)?.name ?? code).join('; '),
    [categories.data],
  );

  const { mutateAsync: save } = useSaveItem();
  const confirmToggle = useConfirmToggleActive();
  const toggleActive = useCallback(
    (row: ItemRow) =>
      confirmToggle(row.name, row.isActive, () =>
        save({ id: row.id, input: { ...toInput(row), isActive: !row.isActive } }),
      ),
    [confirmToggle, save],
  );
  const columns = useMemo(
    () => buildItemColumns({ formatCategories, onToggleActive: toggleActive }),
    [formatCategories, toggleActive],
  );

  const totalRow = useMemo(
    () => [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${stats.count}`,
        stockQuantity: totals.quantity,
        stockValue: totals.value,
        categoryCodes: [] as string[],
      } as unknown as ItemGridRow,
    ],
    [stats.count, totals],
  );

  /** Cộng tồn của các dòng đang hiển thị (sau lọc). */
  const handleModelUpdated = (event: ModelUpdatedEvent<ItemGridRow>) => {
    gridProps.onModelUpdated(event);
    let quantity = 0;
    let value = 0;
    event.api.forEachNodeAfterFilter((node) => {
      quantity += node.data?.stockQuantity ?? 0;
      value += node.data?.stockValue ?? 0;
    });
    setTotals((prev) => (prev.quantity === quantity && prev.value === value ? prev : { quantity, value }));
  };

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa vật tư hàng hóa',
      content: `Bạn có chắc muốn xóa "${selected.name}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success('Đã xóa vật tư hàng hóa.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const [importing, setImporting] = useState(false);

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, 'vat-tu-hang-hoa', 'Danh sách vật tư, hàng hóa, dịch vụ');
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => setForm({ mode: 'copy', source: selected }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => setForm({ mode: 'edit', source: selected }) },
    { key: 'bulk-edit', label: 'Sửa hàng loạt', icon: <FormOutlined />, disabled: none, onClick: notReady },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: () => void list.refetch() },
    { key: 'import', label: 'Nhập excel', icon: <ImportOutlined />, title: 'Nhập danh mục từ file Excel', onClick: () => setImporting(true) },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, onClick: notReady },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Vật tư hàng hóa</h1>
      <Toolbar actions={actions} />
      <div className="filter-bar">
        <label>Nhóm vật tư, hàng hóa, dịch vụ</label>
        <Select
          size="small"
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: 260 }}
          value={categoryCode}
          options={categoryOptions}
          onChange={(value: string | undefined) => setCategoryCode(value ?? null)}
        />
      </div>

      <div className="page-grid">
        <DataGrid<ItemGridRow>
          {...gridProps}
          onModelUpdated={handleModelUpdated}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) =>
            event.data && !event.node.rowPinned && setForm({ mode: 'edit', source: event.data })
          }
        />
      </div>

      <ItemInfoPanel item={selected} />

      {importing && <ImportExcelModal entity="items" onClose={() => setImporting(false)} />}
      {form && <ItemFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
