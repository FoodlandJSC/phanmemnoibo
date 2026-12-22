import { useMemo, useState } from 'react';
import { PlusOutlined } from '@ant-design/icons';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import type { AccountObject } from '@foodland/shared';
import { useAccountObjects } from '@/features/catalog/account-objects';
import { DetailGrid } from '@/shared/grid';
import { Button, Checkbox, useAppApi } from '@/shared/ui';
import { useAssignCustomers } from '../hooks/useEmployees';
import { AddCustomersModal } from './AddCustomersModal';

const GRID_DEFAULT_COL_DEF: ColDef = {};
const getRowId = (row: AccountObject) => row.id;

type CellProps = ICellRendererParams<AccountObject> & { onUntick: (row: AccountObject) => void };

/** Ô tích "đang chăm sóc": bỏ tích thì khách thôi thuộc nhân viên này (về "chưa giao ai"). */
function CareCell({ data, node, onUntick }: CellProps) {
  if (!data || node.rowPinned) return null;
  return <Checkbox aria-label="Đang chăm sóc" checked onChange={() => onUntick(data)} />;
}

/** Tab dưới danh sách nhân viên: khách đang do nhân viên này chăm, bỏ tích để thôi chăm, nút thêm khách mới chăm. */
export function EmployeeCustomersPanel({ employee }: { employee: AccountObject }) {
  const { message } = useAppApi();
  const customers = useAccountObjects('customer');
  const assign = useAssignCustomers(employee.id);
  const [adding, setAdding] = useState(false);

  const mine = useMemo(() => (customers.data ?? []).filter((c) => c.salesPersonId === employee.id), [customers.data, employee.id]);

  const untick = async (row: AccountObject) => {
    try {
      await assign.mutateAsync({ remove: [row.id] });
      message.success(`${employee.name} thôi chăm sóc ${row.name}.`);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const columns = useMemo<ColDef<AccountObject>[]>(
    () => [
      {
        colId: 'care',
        headerName: 'Đang chăm sóc',
        width: 130,
        filter: false,
        sortable: false,
        floatingFilter: false,
        cellRenderer: CareCell,
        cellRendererParams: { onUntick: untick },
        cellStyle: { textAlign: 'center' },
        headerClass: 'header-center',
      },
      { field: 'code', headerName: 'Mã khách hàng', width: 150 },
      { field: 'name', headerName: 'Tên khách hàng', width: 280 },
      { field: 'address', headerName: 'Địa chỉ', width: 300 },
      { field: 'region', headerName: 'Vùng miền', width: 130 },
      { field: 'phone', headerName: 'Điện thoại', width: 130 },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [employee.id],
  );

  return (
    <>
      <div className="page-detail-tab emp-care-head">
        <span>Khách hàng đang chăm sóc ({mine.length})</span>
        <Button size="small" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
          Thêm khách hàng chăm sóc
        </Button>
      </div>
      <div className="page-detail">
        <DetailGrid<AccountObject>
          rows={mine}
          columns={columns}
          labelField="code"
          getRowId={getRowId}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          loading={customers.isFetching}
        />
      </div>
      {adding && <AddCustomersModal employee={employee} onClose={() => setAdding(false)} />}
    </>
  );
}
