import { useMemo, useState } from 'react';
import type { ToolType } from '@foodland/shared';
import { LookupSelect, type LookupColumn } from '@/shared/ui';
import { useToolTypes } from '../hooks/useToolTypes';
import { ToolTypeFormModal } from './ToolTypeFormModal';

const columns: LookupColumn<ToolType>[] = [
  { title: 'Mã loại CCDC', width: 140, render: (t) => t.code },
  { title: 'Tên loại CCDC', width: 260, render: (t) => t.name },
];
const getId = (t: ToolType) => t.id;
const getName = (t: ToolType) => t.name;

/** Ô chọn loại công cụ dụng cụ; có nút "+" thêm nhanh như MISA. */
export function ToolTypeSelect({ id, value, onChange, disabled }: { id?: string; value?: string | null; onChange?: (value: string | null) => void; disabled?: boolean }) {
  const types = useToolTypes();
  const [adding, setAdding] = useState(false);
  const rows = useMemo(() => (types.data ?? []).filter((t) => t.isActive || t.id === value), [types.data, value]);
  return (
    <>
      <LookupSelect id={id} rows={rows} columns={columns} getValue={getId} getLabel={getName} value={value} onChange={onChange} onAdd={() => setAdding(true)} disabled={disabled} />
      {adding && <ToolTypeFormModal mode="create" onClose={() => setAdding(false)} onSaved={(type) => onChange?.(type.id)} />}
    </>
  );
}
