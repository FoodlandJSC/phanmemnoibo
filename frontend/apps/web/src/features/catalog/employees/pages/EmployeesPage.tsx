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
import { ACCOUNT_ROLES, otherRolesOf, type AccountObject } from '@foodland/shared';
import { useDepartments } from '@/features/catalog/departments';
import { DataGrid, useListGrid } from '@/shared/grid';
import { useConfirmToggleActive } from '@/shared/hooks/useConfirmToggleActive';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { EmployeeFormModal, type EmployeeFormMode } from '../components/EmployeeFormModal';
import { EmployeeCustomersPanel } from '../components/EmployeeCustomersPanel';
import { buildEmployeeColumns, type EmployeeRow } from '../config/columns';
import { useDeleteEmployee, useEmployees, useSaveEmployee } from '../hooks/useEmployees';
import { usePermissions } from '@/shared/auth/access';
import { exportGrid } from '@/shared/grid/exportGrid';

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Danh mục Nhân viên. */
export function EmployeesPage() {
  const { message, modal } = useAppApi();
  const list = useEmployees();
  const departments = useDepartments();
  const remove = useDeleteEmployee();
  const { mutateAsync: save } = useSaveEmployee();
  const confirmToggle = useConfirmToggleActive();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<EmployeeRow>();
  const [form, setForm] = useState<{ mode: EmployeeFormMode; source?: AccountObject } | null>(null);

  const selected = useMemo(() => list.data?.find((e) => e.id === selectedId), [list.data, selectedId]);
  const departmentName = useCallback(
    (code: string) => departments.data?.find((d) => d.code === code)?.name ?? code,
    [departments.data],
  );
  const toggleActive = useCallback(
    ({ id, ...employee }: AccountObject) =>
      confirmToggle(employee.name, employee.isActive, () =>
        save({ id, input: { ...employee, isActive: !employee.isActive } }),
      ),
    [confirmToggle, save],
  );
  const { viewPersonal, roleCode, levelOf } = usePermissions();
  // Gán khách cho nhân viên bán hàng: quản lý mới làm được, tổ bán chỉ có khách của mình.
  const canAssignCustomers = roleCode !== 'SALES' && levelOf('customers') === 'full';
  const columns = useMemo(
    () => buildEmployeeColumns({ departmentName, onToggleActive: toggleActive, viewPersonal }),
    [departmentName, toggleActive, viewPersonal],
  );
  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as EmployeeRow],
    [stats.count],
  );

  const openCreate = () => setForm({ mode: 'create' });
  useHotkey('f9', openCreate, form === null);

  const handleDelete = () => {
    if (!selected) return;
    const others = otherRolesOf(selected, 'employee').map((r) => ACCOUNT_ROLES[r].noun).join(', ');
    const warning = others
      ? ` Người này cũng là ${others}: chỉ bỏ khỏi danh sách nhân viên, danh sách ${others} vẫn còn.`
      : '';
    modal.confirm({
      title: 'Xóa nhân viên',
      content: `Bạn có chắc muốn xóa "${selected.name}" không?${warning}`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          message.success('Đã xóa nhân viên.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const handleExport = () => {
    const api = apiRef.current;
    if (api) exportGrid(api, 'nhan-vien', 'Danh sách nhân viên');
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const none = !selected;

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    { key: 'copy', label: 'Nhân bản', icon: <CopyOutlined />, disabled: none, onClick: () => setForm({ mode: 'copy', source: selected }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: none, onClick: () => setForm({ mode: 'edit', source: selected }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: none, onClick: handleDelete },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, title: 'Tải lại danh sách', onClick: () => void list.refetch() },
    { key: 'import', label: 'Nhập excel', icon: <ImportOutlined />, onClick: notReady },
    { key: 'export', label: 'Xuất excel', icon: <FileExcelOutlined />, title: 'Xuất bảng đang hiện ra file Excel', onClick: handleExport },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Nhân viên</h1>
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<EmployeeRow>
          {...gridProps}
          rowData={list.data ?? []}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) =>
            event.data && !event.node.rowPinned && setForm({ mode: 'edit', source: event.data })
          }
        />
      </div>

      {canAssignCustomers && selected && <EmployeeCustomersPanel employee={selected} />}

      {form && <EmployeeFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />}
    </div>
  );
}
