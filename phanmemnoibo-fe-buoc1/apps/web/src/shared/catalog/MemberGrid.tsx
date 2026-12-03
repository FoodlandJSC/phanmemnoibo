import { useMemo, useRef, useState } from 'react';
import type { ColDef, GridApi, ICellRendererParams } from 'ag-grid-community';
import { DataGrid } from '@/shared/grid';
import { Modal } from '@/shared/ui';

const ADD_ID = '__add__';
const MULTI_SELECT = { mode: 'multiRow' } as const;

function AddRow() {
  return <div className="grid-add-row">Bấm vào đây để thêm mới</div>;
}

type RemoveProps = ICellRendererParams<{ id: string }> & { onRemove: (id: string) => void };

function RemoveCell({ data, node, onRemove }: RemoveProps) {
  if (!data || node.rowPinned) return null;
  return (
    <button type="button" className="grid-remove-row" title="Bỏ khỏi nhóm" onClick={() => onRemove(data.id)}>
      ✕
    </button>
  );
}

interface MemberGridProps<T extends { id: string }> {
  all: T[];
  loading: boolean;
  /** Phải là hằng số khai báo ngoài component. */
  columns: ColDef<T>[];
  pickerTitle: string;
  memberIds: string[];
  onChange: (ids: string[]) => void;
}

/** Danh sách thành viên của nhóm: dòng thêm mới ở đầu lưới mở hộp chọn nhiều dòng. */
export function MemberGrid<T extends { id: string }>({
  all,
  loading,
  columns,
  pickerTitle,
  memberIds,
  onChange,
}: MemberGridProps<T>) {
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [shown, setShown] = useState(0);
  const apiRef = useRef<GridApi<T> | null>(null);

  const addRow = useMemo(() => [{ id: ADD_ID } as T], []);
  const members = useMemo(() => all.filter((p) => memberIds.includes(p.id)), [all, memberIds]);
  const others = useMemo(() => all.filter((p) => !memberIds.includes(p.id)), [all, memberIds]);

  const columnDefs = useMemo<ColDef<T>[]>(
    () => [
      ...columns,
      {
        colId: 'remove',
        headerName: '',
        width: 46,
        pinned: 'right',
        sortable: false,
        filter: false,
        resizable: false,
        cellRenderer: RemoveCell,
        cellRendererParams: { onRemove: (id: string) => onChange(memberIds.filter((m) => m !== id)) },
      },
    ],
    [columns, memberIds, onChange],
  );

  const closePicker = () => {
    setPicking(false);
    setPicked([]);
  };

  return (
    <>
      <div className="group-members">
        <DataGrid<T>
          rowData={members}
          columnDefs={columnDefs}
          loading={loading}
          getRowId={(p) => p.data.id}
          pinnedTopRowData={addRow}
          isFullWidthRow={(p) => p.rowNode.data?.id === ADD_ID}
          fullWidthCellRenderer={AddRow}
          onRowClicked={(e) => e.data?.id === ADD_ID && setPicking(true)}
          onGridReady={(e) => {
            apiRef.current = e.api;
          }}
          onModelUpdated={(e) => setShown(e.api.getDisplayedRowCount())}
        />
      </div>
      <div className="grid-count">Số dòng = {shown}</div>

      <Modal
        open={picking}
        title={pickerTitle}
        width={760}
        okText="Đồng ý"
        cancelText="Hủy bỏ"
        destroyOnHidden
        onCancel={closePicker}
        onOk={() => {
          onChange([...memberIds, ...picked]);
          closePicker();
        }}
      >
        <div className="group-picker">
          <DataGrid<T>
            rowData={others}
            columnDefs={columns}
            getRowId={(p) => p.data.id}
            rowSelection={MULTI_SELECT}
            onSelectionChanged={(e) => setPicked(e.api.getSelectedRows().map((r) => r.id))}
          />
        </div>
      </Modal>
    </>
  );
}
