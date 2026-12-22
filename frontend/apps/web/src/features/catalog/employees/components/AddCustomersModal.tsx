import { useMemo, useState } from 'react';
import type { ColDef, GridApi, GridReadyEvent } from 'ag-grid-community';
import type { AccountObject } from '@foodland/shared';
import { useAccountObjects } from '@/features/catalog/account-objects';
import { DataGrid } from '@/shared/grid';
import { Modal, useAppApi } from '@/shared/ui';
import { useAssignCustomers } from '../hooks/useEmployees';

const GRID_DEFAULT_COL_DEF: ColDef = {};
const ROW_SELECTION = { mode: 'multiRow', checkboxes: true, headerCheckbox: true, enableClickSelection: false, selectAll: 'filtered' } as const;
const getRowId = ({ data }: { data: AccountObject }) => data.id;

const COLUMNS: ColDef<AccountObject>[] = [
  { field: 'code', headerName: 'Mã khách hàng', width: 150 },
  { field: 'name', headerName: 'Tên khách hàng', width: 260 },
  { field: 'address', headerName: 'Địa chỉ', width: 260 },
  { field: 'region', headerName: 'Vùng miền', width: 130 },
  { field: 'phone', headerName: 'Điện thoại', width: 130 },
];

/** Bảng khách chưa có người chăm sóc để tích chọn giao cho nhân viên. */
export function AddCustomersModal({ employee, onClose }: { employee: AccountObject; onClose: () => void }) {
  const { message } = useAppApi();
  const customers = useAccountObjects('customer');
  const assign = useAssignCustomers(employee.id);
  const [api, setApi] = useState<GridApi<AccountObject> | null>(null);
  const [count, setCount] = useState(0);

  const free = useMemo(() => (customers.data ?? []).filter((c) => !c.salesPersonId && c.isActive), [customers.data]);

  const submit = async () => {
    const ids = (api?.getSelectedRows() ?? []).map((row) => row.id);
    if (ids.length === 0) return;
    try {
      const result = await assign.mutateAsync({ add: ids });
      message.success(`${employee.name} nhận thêm ${result.added} khách hàng.`);
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  return (
    <Modal
      open
      width={1000}
      title={`Thêm khách hàng chăm sóc cho ${employee.name}`}
      okText={count ? `Giao ${count} khách` : 'Giao khách'}
      cancelText="Không"
      okButtonProps={{ disabled: count === 0, loading: assign.isPending }}
      onOk={() => void submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      <p style={{ margin: '0 0 8px' }}>
        Danh sách khách chưa có người chăm sóc ({free.length}). Lọc theo cột rồi tích chọn khách muốn giao, ô tích ở tiêu đề chọn hết các khách đang hiện.
      </p>
      <div style={{ height: 460 }}>
        <DataGrid<AccountObject>
          rowData={free}
          columnDefs={COLUMNS}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          getRowId={getRowId}
          rowSelection={ROW_SELECTION}
          loading={customers.isFetching}
          onGridReady={(event: GridReadyEvent<AccountObject>) => setApi(event.api)}
          onSelectionChanged={(event) => setCount(event.api.getSelectedRows().length)}
        />
      </div>
    </Modal>
  );
}
