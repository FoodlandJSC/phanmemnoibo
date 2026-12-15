import type { Column, GridApi, IRowNode, ValueFormatterParams } from 'ag-grid-community';
import { downloadExcel, excelDate, excelNumber, type ExcelCell, type ExcelColumn, type ExcelRow } from '@/shared/lib/excel';

const NUMBER_TEXT = /^[-(]?[\d.,]+\)?%?$/;
const DATE_TEXT = /^\d{2}\/\d{2}\/\d{4}$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;

/** Chữ đang hiện trong ô (theo valueFormatter của cột). */
function cellOf(api: GridApi, node: IRowNode, column: Column): ExcelCell {
  const value: unknown = api.getCellValue({ rowNode: node, colKey: column });
  const colDef = column.getColDef();
  const format = colDef.valueFormatter;
  const shown: unknown =
    typeof format === 'function' ? format({ value, data: node.data, node, column, colDef, api, context: undefined } as unknown as ValueFormatterParams) : value;

  if (shown === null || shown === undefined || shown === '') return null;
  if (typeof value === 'number' && !String(shown).includes('%') && NUMBER_TEXT.test(String(shown).replace(/\s/g, ''))) return excelNumber(value);
  if (typeof value === 'string' && ISO_DAY.test(value) && DATE_TEXT.test(String(shown))) return excelDate(value);
  if (typeof shown === 'boolean') return shown ? 'Có' : 'Không';
  return String(shown);
}

/**
 * Xuất lưới ra Excel đúng như đang hiện: các cột đang hiện theo thứ tự trên màn hình, dòng sau khi lọc và sắp xếp,
 * và dòng tổng ở chân lưới. Cột không có tiêu đề (ô tích chọn, nút xóa) không xuất.
 */
// `GridApi` không chỉ rõ kiểu dòng: hàm chỉ đọc cột và ô, dùng được cho mọi lưới.
export function exportGrid(api: GridApi, fileName: string, title: string, subtitle?: string) {
  const shown = api.getAllDisplayedColumns().filter((c) => api.getDisplayNameForColumn(c, 'header') && c.getColId() !== 'logo');
  const columns: ExcelColumn[] = shown.map((column) => {
    const colDef = column.getColDef();
    const parent = column.getParent();
    const types = ([] as string[]).concat(colDef.type ?? []);
    const center = (colDef.headerClass as string | undefined) === 'header-center';
    return {
      header: api.getDisplayNameForColumn(column, 'header'),
      group: (parent && api.getDisplayNameForColumnGroup(parent, 'header')) || undefined,
      width: column.getActualWidth(),
      align: types.includes('rightAligned') || types.includes('numericColumn') ? 'right' : center ? 'center' : undefined,
    };
  });

  const rows: ExcelRow[] = [];
  api.forEachNodeAfterFilterAndSort((node) => {
    if (!node.rowPinned) rows.push({ cells: shown.map((column) => cellOf(api, node, column)) });
  });
  for (let i = 0; i < api.getPinnedBottomRowCount(); i++) {
    const node = api.getPinnedBottomRow(i);
    if (node) rows.push({ kind: 'total', cells: shown.map((column) => cellOf(api, node, column)) });
  }
  void downloadExcel({ fileName, title, subtitle, columns, rows });
}
