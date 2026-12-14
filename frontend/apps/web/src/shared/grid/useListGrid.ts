import { useCallback, useRef, useState } from 'react';
import type { GetRowIdParams, GridApi, GridReadyEvent, ModelUpdatedEvent } from 'ag-grid-community';

const ROW_SELECTION = { mode: 'singleRow', checkboxes: false, enableClickSelection: true } as const;

const getRowId = <T extends { id: string }>(params: GetRowIdParams<T>) => params.data.id;

/**
 * Hành vi chung của lưới trang danh sách: chọn một dòng, đếm và cộng tổng dòng đang hiển thị,
 * bỏ chọn dòng bị bộ lọc cột ẩn đi.
 *
 * `sumOf` phải là hàm khai báo ngoài component.
 */
export function useListGrid<T extends { id: string }>(sumOf?: (row: T) => number) {
  const apiRef = useRef<GridApi<T> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stats, setStats] = useState({ count: 0, sum: 0 });

  const onGridReady = useCallback((event: GridReadyEvent<T>) => {
    apiRef.current = event.api;
  }, []);

  const onModelUpdated = useCallback(
    (event: ModelUpdatedEvent<T>) => {
      let count = 0;
      let sum = 0;
      const visibleIds = new Set<string>();
      event.api.forEachNodeAfterFilter((node) => {
        if (!node.data) return;
        count += 1;
        sum += sumOf ? sumOf(node.data) : 0;
        visibleIds.add(node.data.id);
      });
      setStats((prev) => (prev.count === count && prev.sum === sum ? prev : { count, sum }));

      for (const node of event.api.getSelectedNodes()) {
        if (node.data && !visibleIds.has(node.data.id)) node.setSelected(false);
      }
    },
    [sumOf],
  );

  const onSelectionChanged = useCallback(() => {
    const row = apiRef.current?.getSelectedRows()[0];
    setSelectedId(row ? row.id : null);
  }, []);

  /** Thứ tự các dòng đang hiển thị (sau lọc và sắp xếp). */
  const visibleIds = useCallback(() => {
    const ids: string[] = [];
    apiRef.current?.forEachNodeAfterFilterAndSort((node) => {
      if (node.data) ids.push(node.data.id);
    });
    return ids;
  }, []);

  return {
    apiRef,
    selectedId,
    setSelectedId,
    stats,
    visibleIds,
    gridProps: {
      getRowId: getRowId<T>,
      rowSelection: ROW_SELECTION,
      onGridReady,
      onModelUpdated,
      onSelectionChanged,
    },
  };
}
