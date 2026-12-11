import { useMemo, useState } from 'react';
import { buildGroupTree, flattenGroupTree, type Department, type TreeNode } from '@foodland/shared';
import { LookupSelect, type LookupColumn } from '@/shared/ui';
import { useDepartments } from '../hooks/useDepartments';
import { DepartmentFormModal } from './DepartmentFormModal';

type Row = TreeNode<Department>;

const indent = (depth: number) => '\u00a0\u00a0\u00a0'.repeat(depth);

const columns: LookupColumn<Row>[] = [
  { title: 'Mã đơn vị', width: 130, render: (d) => indent(d.depth) + d.code },
  { title: 'Tên đơn vị', width: 220, render: (d) => d.name },
];

const getValue = (d: Row) => d.code;
const getLabel = (d: Row) => d.name;

interface DepartmentSelectProps {
  id?: string;
  value?: string | null;
  onChange?: (code: string | null) => void;
  disabled?: boolean;
}

/** Ô chọn "Đơn vị" dạng cây, nút "+" thêm đơn vị. */
export function DepartmentSelect({ id, value, onChange, disabled }: DepartmentSelectProps) {
  const departments = useDepartments();
  const [adding, setAdding] = useState(false);
  const rows = useMemo(
    () => flattenGroupTree(buildGroupTree(departments.data ?? [])).filter((d) => d.isActive || d.code === value),
    [departments.data, value],
  );

  return (
    <>
      <LookupSelect<Row>
        id={id}
        value={value || null}
        onChange={onChange}
        disabled={disabled}
        onAdd={() => setAdding(true)}
        rows={rows}
        columns={columns}
        getValue={getValue}
        getLabel={getLabel}
        loading={departments.isLoading}
      />
      {adding && (
        <DepartmentFormModal onClose={() => setAdding(false)} onSaved={(d) => onChange?.(d.code)} />
      )}
    </>
  );
}
