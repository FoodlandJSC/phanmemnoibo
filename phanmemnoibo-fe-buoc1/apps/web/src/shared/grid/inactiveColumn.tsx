import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import type { CustomFloatingFilterProps } from 'ag-grid-react';
import { Checkbox } from '@/shared/ui';

type CellProps<T> = ICellRendererParams<T> & { onToggle: (row: T) => void };

/** Ô tích chỉ đổi khi dữ liệu đổi: bấm vào thì trang hỏi lại rồi mới lưu. */
function InactiveCell<T extends { isActive: boolean }>({ data, node, onToggle }: CellProps<T>) {
  if (!data || node.rowPinned) return null;
  return <Checkbox aria-label="Ngừng theo dõi" checked={!data.isActive} onChange={() => onToggle(data)} />;
}

/** Ô lọc 3 trạng thái như MISA: tất cả → đang ngừng → đang theo dõi. */
function InactiveFilter({ model, onModelChange }: CustomFloatingFilterProps) {
  const value = (model as { filter?: string } | null)?.filter;
  const next = !value ? 'Có' : value === 'Có' ? 'Không' : null;
  return (
    <div className="grid-check-filter">
      <Checkbox
        aria-label="Lọc ngừng theo dõi"
        title="Bấm để lọc: đang ngừng / đang theo dõi / tất cả"
        indeterminate={!value}
        checked={value === 'Có'}
        onChange={() => onModelChange(next && { filterType: 'text', type: 'equals', filter: next })}
      />
    </div>
  );
}

/** Cột "Ngừng theo dõi" dạng ô tích, dùng chung cho các danh mục. */
export function inactiveColumn<T extends { isActive: boolean }>(onToggle: (row: T) => void): ColDef<T> {
  return {
    colId: 'inactive',
    headerName: 'Ngừng theo dõi',
    width: 140,
    // Giá trị chữ dùng cho lọc, sắp xếp và xuất file.
    valueGetter: (p) => (!p.data || p.node?.rowPinned ? '' : p.data.isActive ? 'Không' : 'Có'),
    cellRenderer: InactiveCell,
    cellRendererParams: { onToggle },
    filter: 'agTextColumnFilter',
    floatingFilterComponent: InactiveFilter,
    suppressFloatingFilterButton: true,
    suppressHeaderFilterButton: true,
    cellStyle: { textAlign: 'center' },
    headerClass: 'header-center',
  };
}
