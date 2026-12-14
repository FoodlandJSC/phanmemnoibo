import { useCallback, useMemo } from 'react';
import type {
  CellValueChangedEvent,
  ColDef,
  ColGroupDef,
  ICellRendererParams,
  RowClickedEvent,
} from 'ag-grid-community';
import { DataGrid } from './DataGrid';

const ADD_ID = '__add__';
const DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false, sortable: false };

function AddRow() {
  return <div className="grid-add-row">Bấm vào đây để thêm mới</div>;
}

type RemoveCellProps = ICellRendererParams<{ id: string }> & { onRemove: (id: string) => void };

function RemoveCell({ data, node, onRemove }: RemoveCellProps) {
  if (!data || node.rowPinned) return null;
  return (
    <button type="button" className="grid-remove-row" title="Xóa dòng" onClick={() => onRemove(data.id)}>
      ✕
    </button>
  );
}

interface EditableListGridProps<T extends { id: string }> {
  rows: T[];
  /** Phải là hằng số khai báo ngoài component. */
  columns: (ColDef<T> | ColGroupDef<T>)[];
  /** Dòng tổng ghim ở đáy. */
  totalRow?: T[];
  createRow: () => T;
  /**
   * `edited` có khi người dùng vừa sửa một ô. AG Grid ghi thẳng giá trị mới vào đối tượng của dòng
   * (để bấm nút ngay khi đang gõ vẫn đọc đúng), nên không so được trước và sau bằng dữ liệu.
   */
  onChange?: (rows: T[], edited?: { id: string; field: string }) => void;
  /** Bấm vào một dòng dữ liệu (không phải dòng "thêm mới"): để hiện chi tiết của dòng ở khung bên dưới. */
  onSelect?: (id: string) => void;
  readOnly?: boolean;
  /** Danh sách cố định (lấy từ chứng từ khác): vẫn sửa ô được, nhưng không thêm, không xóa dòng. */
  fixedRows?: boolean;
  height?: number;
}

/** Lưới nhập danh sách con trong form: sửa tại chỗ, dòng "thêm mới" ở cuối, nút xóa từng dòng. */
export function EditableListGrid<T extends { id: string }>({
  rows,
  columns,
  createRow,
  onChange,
  onSelect,
  readOnly = false,
  fixedRows = false,
  height = 160,
  totalRow,
}: EditableListGridProps<T>) {
  const addRow = useMemo(() => ({ id: ADD_ID }) as T, []);
  const rowData = useMemo(() => (readOnly || fixedRows ? rows : [...rows, addRow]), [rows, readOnly, fixedRows, addRow]);

  const remove = useCallback((id: string) => onChange?.(rows.filter((r) => r.id !== id)), [rows, onChange]);

  const columnDefs = useMemo<(ColDef<T> | ColGroupDef<T>)[]>(() => {
    if (readOnly) return columns;
    if (fixedRows) return columns.map((c) => ('children' in c ? c : { editable: true, ...c }));
    return [
      // Cột gộp giữ nguyên: cột con tự khai báo editable.
      ...columns.map((c) => ('children' in c ? c : { editable: true, ...c })),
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
  }, [columns, readOnly, fixedRows, remove]);

  const handleCellValueChanged = (event: CellValueChangedEvent<T>) => {
    onChange?.(
      rows.map((r) => (r.id === event.data.id ? { ...event.data } : r)),
      { id: event.data.id, field: event.colDef.field ?? '' },
    );
  };

  const handleRowClicked = (event: RowClickedEvent<T>) => {
    if (event.data?.id === ADD_ID) onChange?.([...rows, createRow()]);
    else if (event.data && !event.node.rowPinned) onSelect?.(event.data.id);
  };

  return (
    <div style={{ height }}>
      <DataGrid<T>
        rowData={rowData}
        columnDefs={columnDefs}
        defaultColDef={DEFAULT_COL_DEF}
        getRowId={(params) => params.data.id}
        pinnedBottomRowData={totalRow}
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
