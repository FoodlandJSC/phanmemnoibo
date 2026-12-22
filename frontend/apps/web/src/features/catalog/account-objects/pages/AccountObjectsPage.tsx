import { useCallback, useMemo, useState } from 'react';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  FileExcelOutlined,
  FilterOutlined,
  ImportOutlined,
  MessageOutlined,
  PlusOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  ACCOUNT_ROLES,
  buildGroupTree,
  codesInGroup,
  flattenGroupTree,
  otherRolesOf,
  type AccountObject,
  type PartnerRole,
} from '@foodland/shared';
import { useEmployees } from '@/features/catalog/employees';
import { useGroupNames, usePartnerGroups } from '@/features/catalog/partner-groups';
import { usePermissions } from '@/shared/auth/access';
import { DataGrid, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { Radio, Select, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { AccountObjectFormModal, type AccountObjectFormMode } from '../components/AccountObjectFormModal';
import { AccountObjectInfoPanel } from '../components/AccountObjectInfoPanel';
import { ROLE_CONFIG } from '../config/roles';
import type { AccountObjectColumnContext, AccountObjectRow } from '../config/rows';
import { useAccountObjects, useDeleteAccountObject, useSaveAccountObject } from '../hooks/useAccountObjects';
import { exportGrid } from '@/shared/grid/exportGrid';
import { ImportExcelModal } from '@/shared/import';

type KindFilter = 'organization' | 'person' | 'all';

const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'organization', label: 'Tổ chức' },
  { value: 'person', label: 'Cá nhân' },
  { value: 'all', label: 'Cả hai' },
];

const GRID_DEFAULT_COL_DEF: ColDef = {};
/** Giá trị của ô lọc nhân viên: khách chưa giao ai. */
const NO_EMPLOYEE = '__none';

interface AccountObjectsPageProps {
  role: PartnerRole;
  /** Phải là hàm khai báo ngoài component. */
  buildColumns: (context: AccountObjectColumnContext) => ColDef<AccountObjectRow>[];
}

/** Danh mục Khách hàng / Nhà cung cấp: lưới phía trên, thông tin chung của dòng đang chọn phía dưới. */
export function AccountObjectsPage({ role, buildColumns }: AccountObjectsPageProps) {
  const config = ROLE_CONFIG[role];
  const { message, modal } = useAppApi();
  const list = useAccountObjects(role);
  const remove = useDeleteAccountObject(role);
  const { apiRef, selectedId, stats, gridProps } = useListGrid<AccountObjectRow>();
  const { levelOf, roleCode } = usePermissions();
  const employees = useEmployees();

  const [kind, setKind] = useState<KindFilter>('all');
  const [groupCode, setGroupCode] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [form, setForm] = useState<{ mode: AccountObjectFormMode; source?: AccountObject } | null>(null);

  const groups = usePartnerGroups();
  const formatGroups = useGroupNames();
  const groupOptions = useMemo(
    () => flattenGroupTree(buildGroupTree(groups.data ?? [])).map((g) => ({ value: g.code, label: g.name })),
    [groups.data],
  );

  // [GIẢ ĐỊNH] Lọc theo nhóm cha thì gồm cả đối tượng của các nhóm con.
  const groupCodes = useMemo(
    () => (groupCode ? codesInGroup(groups.data ?? [], groupCode) : null),
    [groupCode, groups.data],
  );

  const isCustomerList = role === 'customer';
  // Tổ bán chỉ có khách của mình nên không cần lọc, chia lại hay đếm theo nhân viên.
  const manager = isCustomerList && roleCode !== 'SALES' && levelOf('customers') === 'full';
  const employeeName = useCallback(
    (id: string | null) => (id ? ((employees.data ?? []).find((e) => e.id === id)?.name ?? '') : ''),
    [employees.data],
  );
  const customerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let none = 0;
    for (const o of list.data ?? []) {
      if (!o.salesPersonId) none += 1;
      else counts.set(o.salesPersonId, (counts.get(o.salesPersonId) ?? 0) + 1);
    }
    return { counts, none };
  }, [list.data]);
  const employeeOptions = useMemo(
    () => [
      { value: NO_EMPLOYEE, label: `Chưa giao ai (${customerCounts.none})` },
      ...(employees.data ?? [])
        .filter((e) => customerCounts.counts.has(e.id))
        .map((e) => ({ value: e.id, label: `${e.name} (${customerCounts.counts.get(e.id)})` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'vi')),
    ],
    [employees.data, customerCounts],
  );

  const rows = useMemo(
    () =>
      (list.data ?? []).filter(
        (o) =>
          (kind === 'all' || o.isOrganization === (kind === 'organization')) &&
          (!groupCodes || o.groupCodes.some((code) => groupCodes.has(code))) &&
          (!isCustomerList || !employeeId || (employeeId === NO_EMPLOYEE ? !o.salesPersonId : o.salesPersonId === employeeId)),
      ),
    [list.data, kind, groupCodes, isCustomerList, employeeId],
  );
  const selected = useMemo(() => list.data?.find((o) => o.id === selectedId), [list.data, selectedId]);
  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}`, groupCodes: [] as string[] } as unknown as AccountObjectRow],
    [stats.count],
  );

  const { mutateAsync: save } = useSaveAccountObject();
  const confirmToggle = useConfirmToggleActive();
  const toggleActive = useCallback(
    ({ id, ...object }: AccountObject) =>
      confirmToggle(object.name, object.isActive, () => save({ id, input: { ...object, isActive: !object.isActive } })),
    [confirmToggle, save],
  );
  const columns = useMemo(
    () => buildColumns({ formatGroups, onToggleActive: toggleActive, employeeName }),
    [buildColumns, formatGroups, toggleActive, employeeName],
  );

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    const others = otherRolesOf(selected, role).map((r) => ACCOUNT_ROLES[r].noun).join(', ');
    const warning = others
      ? ` Đối tượng này cũng là ${others}: chỉ bỏ khỏi danh sách ${config.noun}, danh sách ${others} vẫn còn.`
      : '';
    modal.confirm({
      title: `Xóa ${config.noun}`,
      content: `Bạn có chắc muốn xóa "${selected.name}" không?${warning}`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success(`Đã xóa ${config.noun}.`);
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, config.exportName, `Danh sách ${config.title.toLocaleLowerCase('vi')}`);
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => setForm({ mode: 'copy', source: selected }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => setForm({ mode: 'edit', source: selected }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: () => void list.refetch() },
    { key: 'import', label: 'Nhập excel', icon: <ImportOutlined />, title: 'Nhập danh mục từ file Excel', onClick: () => setImporting(true) },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">{config.title}</h1>
      <Toolbar actions={actions} />
      <div className="filter-bar">
        <Radio.Group value={kind} options={KIND_OPTIONS} onChange={(e) => setKind(e.target.value as KindFilter)} />
        <div className="toolbar-spacer" />
        {manager && (
          <>
            <label>NV bán hàng</label>
            <Select
              size="small"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Tất cả"
              style={{ width: 260 }}
              value={employeeId}
              options={employeeOptions}
              onChange={(value: string | undefined) => setEmployeeId(value ?? null)}
            />
          </>
        )}
        <label>Nhóm KH, NCC</label>
        <Select
          size="small"
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ width: 240 }}
          value={groupCode}
          options={groupOptions}
          onChange={(value: string | undefined) => setGroupCode(value ?? null)}
        />
      </div>

      <div className="page-grid">
        <DataGrid<AccountObjectRow>
          {...gridProps}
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

      <div className="page-detail-tab">Thông tin chung</div>
      <AccountObjectInfoPanel object={selected} />

      {importing && <ImportExcelModal entity={role === 'customer' ? 'customers' : 'vendors'} onClose={() => setImporting(false)} />}
      {form && (
        <AccountObjectFormModal role={role} mode={form.mode} source={form.source} onClose={() => setForm(null)} />
      )}
    </div>
  );
}
