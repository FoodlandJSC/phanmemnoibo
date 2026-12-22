import { useMemo, useState } from 'react';
import {
  EditOutlined,
  FileExcelOutlined,
  FilterOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { profileName, USER_STATUS_LABELS, type AppUser } from '@foodland/shared';
import type { ColDef } from 'ag-grid-community';
import { useEmployees } from '@/features/catalog/employees';
import { useRoles } from '@/features/system/roles';
import type { CatalogFormMode } from '@/shared/catalog';
import { DataGrid, useListGrid } from '@/shared/grid';
import { exportGrid } from '@/shared/grid/exportGrid';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { UserFormModal } from '../components/UserFormModal';
import { useResetTwoFactor, useUsers } from '../hooks/useUsers';

type Row = AppUser & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};

/** Người dùng phần mềm. Không có nút Xóa: nghỉ việc thì chuyển trạng thái "Ngừng". */
export function UsersPage() {
  const list = useUsers();
  const { message, modal } = useAppApi();
  const resetTwoFactor = useResetTwoFactor();
  const roles = useRoles();
  const employees = useEmployees();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ mode: CatalogFormMode; source?: AppUser } | null>(null);

  const selected = useMemo(
    () => list.data?.find((u) => u.id === selectedId),
    [list.data, selectedId],
  );
  const columns = useMemo<ColDef<Row>[]>(() => {
    const roleNames = new Map((roles.data ?? []).map((r) => [r.code, r.name]));
    const employeeNames = new Map(
      (employees.data ?? []).map((e) => [e.id, `${e.code} - ${e.name}`]),
    );
    return [
      {
        field: 'userCode',
        headerName: 'Mã người dùng',
        width: 140,
        valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string),
      },
      {
        colId: 'name',
        headerName: 'Họ và tên',
        width: 200,
        valueGetter: (p) => (p.data?.totalLabel || !p.data ? '' : profileName(p.data)),
      },
      { field: 'email', headerName: 'Email đăng nhập', width: 220 },
      {
        colId: 'role',
        headerName: 'Vai trò',
        width: 160,
        valueGetter: (p) => roleNames.get(p.data?.roleCode ?? '') ?? '',
      },
      { field: 'jobTitle', headerName: 'Chức danh', width: 180 },
      { field: 'phone', headerName: 'Điện thoại', width: 130 },
      {
        colId: 'employee',
        headerName: 'Nhân viên liên kết',
        flex: 1,
        minWidth: 200,
        valueGetter: (p) => employeeNames.get(p.data?.employeeId ?? '') ?? '',
      },
      {
        colId: 'twoFactor',
        headerName: 'Xác thực 2 yếu tố',
        width: 150,
        valueGetter: (p) =>
          p.data?.totalLabel || !p.data ? '' : p.data.twoFactorEnabled ? 'Đang bật' : 'Tắt',
      },
      {
        colId: 'status',
        headerName: 'Trạng thái',
        width: 140,
        valueGetter: (p) =>
          p.data?.totalLabel || !p.data ? '' : USER_STATUS_LABELS[p.data.status],
      },
    ];
  }, [roles.data, employees.data]);
  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${stats.count}` } as Row],
    [stats.count],
  );

  const openCreate = () => setForm({ mode: 'create' });
  const confirmReset = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Tắt xác thực 2 yếu tố',
      content: `Tắt xác thực 2 yếu tố của ${profileName(selected)} (${selected.userCode}). Họ đăng nhập lại chỉ bằng mật khẩu rồi tự bật lại. Dùng khi họ không nhận được email nữa; chỉ làm sau khi xác minh đúng người.`,
      okText: 'Tắt',
      cancelText: 'Hủy',
      okButtonProps: { danger: true },
      onOk: () =>
        resetTwoFactor.mutateAsync(selected.id).then(
          () => void message.success('Đã tắt xác thực 2 yếu tố.'),
          (error: Error) => void message.error(error.message),
        ),
    });
  };
  useHotkey('f9', openCreate, form === null);

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, title: 'Thêm (F9)', onClick: openCreate },
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      disabled: !selected,
      onClick: () => setForm({ mode: 'edit', source: selected }),
    },
    {
      key: 'reset-2fa',
      label: 'Tắt 2 yếu tố',
      icon: <SafetyCertificateOutlined />,
      title: 'Tắt xác thực 2 yếu tố của người đang chọn (họ không nhận được email)',
      disabled: !selected?.twoFactorEnabled,
      onClick: confirmReset,
    },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng đang hiện ra file Excel',
      onClick: () =>
        apiRef.current && exportGrid(apiRef.current, 'nguoi-dung', 'Danh sách người dùng'),
    },
    {
      key: 'reload',
      label: 'Nạp',
      icon: <ReloadOutlined />,
      title: 'Tải lại danh sách',
      onClick: () => void list.refetch(),
    },
    {
      key: 'clear-filter',
      label: 'Bỏ lọc cột',
      icon: <FilterOutlined />,
      onClick: () => apiRef.current?.setFilterModel(null),
    },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Quản lý người dùng</h1>
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<Row>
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
      {form && (
        <UserFormModal mode={form.mode} source={form.source} onClose={() => setForm(null)} />
      )}
    </div>
  );
}
