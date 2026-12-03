import { useCallback, useMemo } from 'react';
import type { CellValueChangedEvent, ColDef, ICellRendererParams, RowClickedEvent } from 'ag-grid-community';
import { DataGrid } from './DataGrid';

const ADD_ID = '__add__';
const DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false, sortable: false };

function AddRow() {
  return <div className="grid-add-row">Bấm vào đây để thêm mới</div>;
}

type RemoveCellProps = ICellRendererParams<{ id: string }> & { onRemove: (id: string) => void };

function RemoveCell({ data, onRemove }: RemoveCellProps) {
  if (!data) return null;
  return (
    <button type="button" className="grid-remove-row" title="Xóa dòng" onClick={() => onRemove(data.id)}>
      ✕
    </button>
  );
}

interface EditableListGridProps<T extends { id: string }> {
  rows: T[];
  /** Phải là hằng số khai báo ngoài component. */
  columns: ColDef<T>[];
  createRow: () => T;
  onChange?: (rows: T[]) => void;
  readOnly?: boolean;
  height?: number;
}

/** Lưới nhập danh sách con trong form: sửa tại chỗ, dòng "thêm mới" ở cuối, nút xóa từng dòng. */
export function EditableListGrid<T extends { id: string }>({
  rows,
  columns,
  createRow,
  onChange,
  readOnly = false,
  height = 160,
}: EditableListGridProps<T>) {
  const addRow = useMemo(() => ({ id: ADD_ID }) as T, []);
  const rowData = useMemo(() => (readOnly ? rows : [...rows, addRow]), [rows, readOnly, addRow]);

  const remove = useCallback((id: string) => onChange?.(rows.filter((r) => r.id !== id)), [rows, onChange]);

  const columnDefs = useMemo<ColDef<T>[]>(() => {
    if (readOnly) return columns;
    return [
      ...columns.map((c) => ({ editable: true, ...c })),
      {
        colId: 'remove',
        headerName: '',
        width: 46,
        pinned: 'right',
        resizable: false,
        cellRenderer: RemoveCell,
        cellRendererParams: { onRemove: remove },
      },
    ];
  }, [columns, readOnly, remove]);

  const handleCellValueChanged = (event: CellValueChangedEvent<T>) => {
    onChange?.(rows.map((r) => (r.id === event.data.id ? { ...event.data } : r)));
  };

  const handleRowClicked = (event: RowClickedEvent<T>) => {
    if (event.data?.id === ADD_ID) onChange?.([...rows, createRow()]);
  };

  return (
    <div style={{ height }}>
      <DataGrid<T>
        rowData={rowData}
        columnDefs={columnDefs}
        defaultColDef={DEFAULT_COL_DEF}
        getRowId={(params) => params.data.id}
        isFullWidthRow={(params) => params.rowNode.data?.id === ADD_ID}
        fullWidthCellRenderer={AddRow}
        onRowClicked={handleRowClicked}
        onCellValueChanged={handleCellValueChanged}
        singleClickEdit
        stopEditingWhenCellsLoseFocus
      />
    </div>
  );
}
