import { useMemo, useState, type ReactNode } from 'react';
import type { ColDef } from 'ag-grid-community';
import { DataGrid, useListGrid } from '@/shared/grid';
import { exportGrid } from '@/shared/grid/exportGrid';
import { Select, Toolbar } from '@/shared/ui';
import { sumOf } from '../config/columns';
import { scopeNoun, type BalanceScope } from '../config/transfer';
import { useBalanceActions } from './useBalanceActions';

const DEFAULT_COL_DEF: ColDef = {};

type Row = { id: string; debit: number; credit: number; totalLabel?: string };

interface DetailTabProps<T extends Row> {
  scope: BalanceScope;
  rows: T[];
  loading: boolean;
  columns: ColDef<T>[];
  describe: (row: T) => string;
  onRemove: (id: string) => Promise<unknown>;
  onReload: () => void;
  withCheck?: boolean;
  renderEntry: (close: () => void, selected: T | undefined) => ReactNode;
}

/** Tab số dư chi tiết (ngân hàng, công nợ): lưới các dòng đã có số dư. */
export function DetailTab<T extends Row>({ scope, rows, loading, columns, describe, onRemove, onReload, withCheck, renderEntry }: DetailTabProps<T>) {
  const { apiRef, selectedId, setSelectedId, gridProps } = useListGrid<T>();
  const [entering, setEntering] = useState(false);
  const selected = rows.find((r) => r.id === selectedId);
  const totalRow = useMemo(() => [{ id: '__total__', totalLabel: `Số dòng = ${rows.length}`, ...sumOf(rows) } as T], [rows]);

  const { actions, dialogs } = useBalanceActions({
    scope,
    onEnter: () => setEntering(true),
    onDelete: async () => {
      await onRemove(selected!.id);
      setSelectedId(null);
    },
    deleteTarget: selected && describe(selected),
    onReload,
    onExport: () => apiRef.current && exportGrid(apiRef.current, `so-du-dau-ky-${scope}`, `Số dư đầu kỳ - ${scopeNoun(scope)}`),
    withCheck,
  });

  return (
    <>
      <Toolbar actions={actions} />
      <div className="filter-bar">
        <label>Loại tiền</label>
        <Select size="small" style={{ width: 90 }} value="VND" options={[{ value: 'VND' }]} />
      </div>
      <div className="page-grid">
        <DataGrid<T>
          {...gridProps}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={loading}
          onRowDoubleClicked={(e) => !e.node.rowPinned && setEntering(true)}
        />
      </div>
      {entering && renderEntry(() => setEntering(false), selected)}
      {dialogs}
    </>
  );
}
