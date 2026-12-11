import { useMemo, useState } from 'react';
import type { AccountObject } from '@foodland/shared';
import { useDepartments } from '@/features/catalog/departments';
import { LookupSelect, type LookupColumn } from '@/shared/ui';
import { useEmployees } from '../hooks/useEmployees';
import { EmployeeFormModal } from './EmployeeFormModal';

const getValue = (e: AccountObject) => e.id;
const getLabel = (e: AccountObject) => `${e.code} - ${e.name}`;

interface EmployeeSelectProps {
  id?: string;
  value?: string | null;
  onChange?: (value: string | null) => void;
  disabled?: boolean;
}

/** Ô chọn nhân viên nhiều cột (NV mua hàng, NV bán hàng...), nút "+" thêm nhân viên. */
export function EmployeeSelect({ id, value, onChange, disabled }: EmployeeSelectProps) {
  const employees = useEmployees();
  const departments = useDepartments();
  const [adding, setAdding] = useState(false);

  const columns = useMemo<LookupColumn<AccountObject>[]>(() => {
    const names = new Map((departments.data ?? []).map((d) => [d.code, d.name]));
    return [
      { title: 'Mã nhân viên', width: 100, render: (e) => e.code },
      { title: 'Tên nhân viên', width: 180, render: (e) => e.name },
      { title: 'Đơn vị', width: 180, render: (e) => names.get(e.departmentCode) ?? e.departmentCode },
      { title: 'ĐT di động', width: 110, render: (e) => e.phone },
    ];
  }, [departments.data]);

  // Nhân viên đã ngừng theo dõi không còn trong ô chọn, trừ người đang được chọn.
  const rows = useMemo(
    () => (employees.data ?? []).filter((e) => e.isActive || e.id === value),
    [employees.data, value],
  );

  return (
    <>
      <LookupSelect
        id={id}
        value={value}
        onChange={onChange}
        disabled={disabled}
        onAdd={() => setAdding(true)}
        rows={rows}
        columns={columns}
        getValue={getValue}
        getLabel={getLabel}
        loading={employees.isLoading}
      />
      {adding && (
        <EmployeeFormModal mode="create" onClose={() => setAdding(false)} onSaved={(e) => onChange?.(e.id)} />
      )}
    </>
  );
}
