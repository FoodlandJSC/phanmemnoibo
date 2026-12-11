import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileExcelOutlined,
  FilterOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MessageOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColDef, ICellRendererParams, RowClassParams } from 'ag-grid-community';
import { buildGroupTree, flattenGroupTree, type TreeNode } from '@foodland/shared';
import { DataGrid, inactiveColumn, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { downloadCsv } from '@/shared/lib/download';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import type { GroupFormState, GroupRecord } from './types';

/** Dòng của lưới cây; dòng tổng ghim ở đáy có `totalLabel`. */
type Row<G extends GroupRecord> = TreeNode<G> & { collapsed?: boolean; totalLabel?: string };

type TreeCellProps = ICellRendererParams<Row<GroupRecord>> & { onToggle: (id: string) => void };

/** Ô mã nhóm: thụt lề theo cấp, nút ⊟/⊞ cho nhóm có nhóm con (AG Grid Community không có cây). */
export function TreeCell({ data, node, onToggle }: TreeCellProps) {
  if (!data) return null;
  if (node.rowPinned) return <>{data.totalLabel}</>;
  return (
    <span style={{ paddingLeft: data.depth * 16 }}>
      {data.hasChildren ? (
        <button
          type="button"
          className="tree-toggle"
          title={data.collapsed ? 'Mở rộng' : 'Thu gọn'}
          onClick={() => onToggle(data.id)}
        >
          {data.collapsed ? '⊞' : '⊟'}
        </button>
      ) : (
        <span className="tree-toggle" />
      )}
      {data.code}
    </span>
  );
}

const GRID_DEFAULT_COL_DEF: ColDef = { sortable: false };

interface TreeCatalogPageProps<G extends GroupRecord> {
  title: string;
  /** Tên gọi một dòng trong thông báo xóa. */
  noun?: string;
  codeHeader: string;
  nameHeader: string;
  /** Cột nằm giữa "Tên" và "Ngừng theo dõi". Phải là hằng số khai báo ngoài component. */
  extraColumns?: ColDef[];
  exportName: string;
  groups: G[];
  loading: boolean;
  onReload: () => void;
  onRemove: (id: string) => Promise<unknown>;
  onSetActive: (id: string, isActive: boolean) => Promise<unknown>;
  renderForm: (state: GroupFormState<G>, close: () => void) => ReactNode;
  /** Nút thêm của riêng từng danh mục, đặt sau "Thu gọn" (ví dụ "Chuyển tài khoản hạch toán..."). */
  extraActions?: ToolbarAction[];
}

/** Trang danh mục nhóm dạng cây. Không sắp xếp theo cột để giữ thứ tự cây. */
export function TreeCatalogPage<G extends GroupRecord>({
  title,
  noun = 'nhóm',
  codeHeader,
  nameHeader,
  extraColumns,
  exportName,
  groups,
  loading,
  onReload,
  onRemove,
  onSetActive,
  renderForm,
  extraActions = [],
}: TreeCatalogPageProps<G>) {
  const { message, modal } = useAppApi();
  const confirmToggle = useConfirmToggleActive();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<Row<G>>();

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [filtering, setFiltering] = useState(false);
  const [form, setForm] = useState<GroupFormState<G> | null>(null);

  const nodes = useMemo(() => flattenGroupTree<G>(buildGroupTree(groups)), [groups]);

  // Đang lọc cột thì trải hết cây để không bỏ sót nhóm nằm trong nhóm đã thu gọn.
  const rows = useMemo<Row<G>[]>(() => {
    let hiddenBelow = Infinity;
    return nodes.flatMap((node) => {
      if (!filtering) {
        if (node.depth > hiddenBelow) return [];
        hiddenBelow = collapsed.has(node.id) ? node.depth : Infinity;
      }
      return [{ ...node, collapsed: !filtering && collapsed.has(node.id) }];
    });
  }, [nodes, collapsed, filtering]);

  const selected = useMemo(() => groups.find((g) => g.id === selectedId), [groups, selectedId]);
  const parentIds = useMemo(() => nodes.filter((g) => g.hasChildren).map((g) => g.id), [nodes]);
  const allCollapsed = parentIds.length > 0 && parentIds.every((id) => collapsed.has(id));

  const toggleNode = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const toggleActive = useCallback(
    (group: Row<G>) => confirmToggle(group.name, group.isActive, () => onSetActive(group.id, !group.isActive)),
    [confirmToggle, onSetActive],
  );

  const columns = useMemo<ColDef<Row<G>>[]>(
    () => [
      {
        colId: 'code',
        headerName: codeHeader,
        width: 290,
        valueGetter: (p) => p.data?.code,
        cellRenderer: TreeCell,
        cellRendererParams: { onToggle: toggleNode },
        // Nút ⊟/⊞ phụ thuộc trạng thái thu gọn chứ không phải mã, nên luôn vẽ lại.
        equals: () => false,
      },
      {
        colId: 'name',
        headerName: nameHeader,
        width: 320,
        flex: extraColumns ? undefined : 1,
        valueGetter: (p) => p.data?.name,
      },
      ...((extraColumns ?? []) as ColDef<Row<G>>[]),
      inactiveColumn<Row<G>>(toggleActive),
    ],
    [codeHeader, nameHeader, extraColumns, toggleNode, toggleActive],
  );

  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${filtering ? stats.count : nodes.length}` } as Row<G>],
    [filtering, stats.count, nodes.length],
  );

  // [GIẢ ĐỊNH] "Thuộc" lấy theo dòng đang chọn: nhóm cha thì là chính nó, nhóm lá thì là cha của nó.
  const openCreate = () => {
    const hasChildren = selected ? parentIds.includes(selected.id) : false;
    setForm({ mode: 'create', parentId: hasChildren ? selected!.id : (selected?.parentId ?? null) });
  };
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: `Xóa ${noun}`,
      content: `Bạn có chắc muốn xóa ${noun} "${selected.name}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await onRemove(selected.id);
          message.success(`Đã xóa ${noun}.`);
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) downloadCsv(exportName, api.getDataAsCsv({ skipPinnedBottom: true }) ?? '');
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => setForm({ mode: 'copy', source: selected }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => setForm({ mode: 'edit', source: selected }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: onReload },
    {
      key: 'collapse',
      label: allCollapsed ? 'Mở rộng' : 'Thu gọn',
      icon: allCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />,
      onClick: () => setCollapsed(new Set(allCollapsed ? [] : parentIds)),
    },
    ...extraActions,
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất file CSV (mở được bằng Excel)', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">{title}</h1>
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<Row<G>>
          {...gridProps}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          getRowClass={(p: RowClassParams<Row<G>>) => (p.data?.hasChildren ? 'tree-parent' : undefined)}
          pinnedBottomRowData={totalRow}
          loading={loading}
          onFilterChanged={(event) => setFiltering(event.api.isAnyFilterPresent())}
          onRowDoubleClicked={(event) =>
            event.data && !event.node.rowPinned && setForm({ mode: 'edit', source: event.data })
          }
        />
      </div>

      {form && renderForm(form, () => setForm(null))}
    </div>
  );
}
