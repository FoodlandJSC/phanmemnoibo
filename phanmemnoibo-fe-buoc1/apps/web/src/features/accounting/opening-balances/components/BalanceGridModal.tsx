import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CloseCircleOutlined, SaveOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { DataGrid } from '@/shared/grid';
import { Button, Modal, useAppApi, SaveButton } from '@/shared/ui';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { sumOf } from '../config/columns';

const DEFAULT_COL_DEF: ColDef = { sortable: false };

type Entry = { id: string; debit: number; credit: number; totalLabel?: string };

interface BalanceGridModalProps<T extends Entry> {
  title: string;
  /** Phần đầu hộp: Số tài khoản, Loại tiền. */
  header: ReactNode;
  entries: T[] | undefined;
  columns: ColDef<T>[];
  note?: string;
  /** Nút riêng đặt trước "Cất". */
  extraButtons?: (rows: T[], setRows: (rows: T[]) => void, selected: T | undefined) => ReactNode;
  /** Hộp chi tiết của một dòng: mở bằng cột "detail" hoặc F6; `update` thay dòng đó mà không mất số đang gõ. */
  renderDetail?: (row: T, close: () => void, update: (next: T) => void) => ReactNode;
  saving: boolean;
  onSave: (rows: T[]) => Promise<unknown>;
  onClose: () => void;
}

/** Hộp nhập số dư dạng lưới: gõ thẳng vào Dư Nợ, Dư Có rồi "Cất". */
export function BalanceGridModal<T extends Entry>({ title, header, entries, columns, note, extraButtons, renderDetail, saving, onSave, onClose }: BalanceGridModalProps<T>) {
  const { message } = useAppApi();
  const [rows, setRows] = useState<T[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detailRow = rows.find((r) => r.id === detailId);

  useHotkey(
    'f6',
    () => {
      if (selectedId) setDetailId(selectedId);
      else message.info('Chọn một dòng rồi nhấn F6.');
    },
    Boolean(renderDetail) && detailId === null,
  );

  useEffect(() => {
    setRows((entries ?? []).map((e) => ({ ...e })));
  }, [entries]);

  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${rows.length}`, ...sumOf(rows) } as T], [rows]);

  const handleSave = async () => {
    try {
      await onSave(rows);
      message.success('Đã cất số dư.');
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không cất được.');
    }
  };

  return (
    <Modal
      open
      title={title}
      width="min(1000px, 96vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={
        <div className="balance-footer">
          <span>{note}</span>
          {extraButtons?.(rows, setRows, rows.find((r) => r.id === selectedId))}
          <SaveButton icon={<SaveOutlined />} loading={saving} disabled={!entries} onClick={() => void handleSave()}>
            Cất
          </SaveButton>
          <Button icon={<CloseCircleOutlined />} onClick={onClose}>
            Đóng
          </Button>
        </div>
      }
    >
      <div className="filter-bar">{header}</div>
      <div style={{ height: '56vh' }}>
        <DataGrid<T>
          rowData={rows}
          columnDefs={columns}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => p.data.id}
          pinnedBottomRowData={totalRow}
          loading={!entries}
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          onCellClicked={(e) => {
            if (e.node.rowPinned || !e.data) return;
            setSelectedId(e.data.id);
            if (renderDetail && e.column.getColId() === 'detail') setDetailId(e.data.id);
          }}
          // Dòng vừa có chi tiết thì ô số dư khóa lại: vẽ lại để đổi màu.
          onRowDataUpdated={(e) => e.api.refreshCells({ force: true })}
          // AG Grid đã ghi giá trị vào đối tượng của dòng; chỉ cần tính lại dòng tổng.
          onCellValueChanged={() => setRows((current) => [...current])}
        />
      </div>
      {detailRow && renderDetail?.(detailRow, () => setDetailId(null), (next) => setRows((current) => current.map((r) => (r.id === next.id ? next : r))))}
    </Modal>
  );
}
