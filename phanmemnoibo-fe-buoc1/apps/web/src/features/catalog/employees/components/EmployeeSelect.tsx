import type { Employee } from '@foodland/shared';
import { LookupSelect, type LookupColumn } from '@/shared/ui';
import { useEmployees } from '../hooks/useEmployees';

const columns: LookupColumn<Employee>[] = [
  { title: 'Mã nhân viên', width: 100, render: (e) => e.code },
  { title: 'Tên nhân viên', width: 180, render: (e) => e.name },
  { title: 'Đơn vị', width: 180, render: (e) => e.department },
  { title: 'ĐT di động', width: 110, render: (e) => e.mobile },
];

const getValue = (e: Employee) => e.id;
const getLabel = (e: Employee) => `${e.code} - ${e.name}`;

interface EmployeeSelectProps {
  value?: string | null;
  onChange?: (value: string | null) => void;
  disabled?: boolean;
  onAdd?: () => void;
}

/** Ô chọn nhân viên nhiều cột (NV mua hàng, NV bán hàng...). */
export function EmployeeSelect(props: EmployeeSelectProps) {
  const employees = useEmployees();
  return (
    <LookupSelect
      {...props}
      rows={employees.data ?? []}
      columns={columns}
      getValue={getValue}
      getLabel={getLabel}
      loading={employees.isLoading}
    />
  );
}
