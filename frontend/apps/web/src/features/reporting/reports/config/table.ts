import type { ReportColumn, ReportGroup, ReportParent, ReportRow, TableReport } from '@foodland/shared';
import { excelDate, type ExcelCell, type ExcelColumn, type ExcelRow } from '@/shared/lib/excel';
import { fmtDate, fmtFixed, fmtNumber } from '@/shared/lib/format';

export type ReportFilters = Record<string, string>;

export function cellText(column: ReportColumn, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  if (column.type === 'date') return fmtDate(String(value));
  if (column.type === 'number' || column.type === 'quantity') {
    if (value === 0 && column.blankZero) return '';
    const format = (n: number) => (column.decimals === undefined ? fmtNumber(n) : fmtFixed(n, column.decimals));
    return column.parens && Number(value) < 0 ? `(${format(-Number(value))})` : format(Number(value));
  }
  return String(value);
}

export const isNumeric = (column: ReportColumn) => column.type === 'number' || column.type === 'quantity';

/** Lọc dòng theo ô lọc của từng cột (chứa chuỗi, số không phân biệt dấu chấm ngăn nghìn). */
export function filterGroups(report: TableReport, filters: ReportFilters): ReportGroup[] {
  const active = report.columns.flatMap((column) => {
    const query = filters[column.key]?.trim().toLowerCase();
    return query ? [{ column, query }] : [];
  });
  if (!active.length) return report.groups.filter((g) => g.rows.length > 0);
  const matches = (row: ReportRow) =>
    active.every(({ column, query }) => {
      const text = cellText(column, row.cells[column.key]).toLowerCase();
      return isNumeric(column) ? text.replace(/\./g, '').includes(query.replace(/\./g, '')) : text.includes(query);
    });
  return report.groups.map((g) => ({ ...g, rows: g.rows.filter(matches) })).filter((g) => g.rows.length > 0);
}

/** Tổng các cột có `sum`. */
export function totalsOf(columns: ReportColumn[], rows: ReportRow[]): Record<string, number> {
  return Object.fromEntries(
    columns.filter((c) => c.sum).map((c) => [c.key, Math.round(rows.reduce((total, r) => total + (Number(r.cells[c.key]) || 0), 0) * 1000) / 1000]),
  );
}

/** Các cấp nhóm trên của một nhóm, từ ngoài vào trong. */
export function parentsOf(group: ReportGroup): ReportParent[] {
  const result: ReportParent[] = [];
  for (let parent = group.parent; parent; parent = parent.parent) result.unshift(parent);
  return result;
}

const numberCell = (column: ReportColumn, value: string | number | null | undefined): ExcelCell => {
  if (value === null || value === undefined || value === '') return null;
  if (value === 0 && column.blankZero) return null;
  const places = column.decimals === undefined ? (Number.isInteger(Number(value)) ? '' : '.##') : column.decimals ? `.${'0'.repeat(column.decimals)}` : '';
  const format = `#,##0${places}`;
  return { value: Number(value), format: column.parens ? `${format};(${format})` : format };
};

const excelCell = (column: ReportColumn, value: string | number | null | undefined): ExcelCell => {
  if (isNumeric(column)) return numberCell(column, value);
  if (column.type === 'date' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return excelDate(value);
  return cellText(column, value);
};

/** Bảng xuất Excel giống bảng trên màn hình: nhóm cấp trên, nhóm, dòng "Cộng" và dòng tổng. */
export function reportSheet(report: TableReport, groups: ReportGroup[], filtered: boolean): { columns: ExcelColumn[]; rows: ExcelRow[] } {
  const { columns } = report;
  const hasSums = columns.some((c) => c.sum);
  const labelAt = columns.findIndex((c) => !c.sum);
  // Số ghi đè (tồn cuối) là của cả nhóm nên đang lọc cột thì không dùng, như ReportTable.
  const sumRow = (label: string, of: ReportRow[], given?: Record<string, number>): ExcelRow => {
    const totals: Record<string, number> = { ...totalsOf(columns, of), ...(filtered ? {} : given) };
    return { kind: 'total', cells: columns.map((c, i) => (c.key in totals ? numberCell(c, totals[c.key]) : i === labelAt ? label : null)) };
  };

  const rows: ExcelRow[] = [];
  const all = groups.flatMap((g) => g.rows);
  let previous: ReportParent[] = [];
  for (const group of groups) {
    const parents = parentsOf(group);
    parents.forEach((parent, depth) => {
      if (previous[depth]?.id === parent.id) return;
      const of = groups.filter((g) => parentsOf(g).some((p) => p.id === parent.id)).flatMap((g) => g.rows);
      const totals: Record<string, number> = { ...totalsOf(columns, of), ...(filtered ? {} : parent.totals) };
      rows.push({ kind: 'group', cells: columns.map((c, i) => (c.key in totals ? numberCell(c, totals[c.key]) : i === 0 ? `${'    '.repeat(depth)}${parent.title}` : null)) });
    });
    previous = parents;
    if (group.title) rows.push({ kind: 'group', cells: [`${group.title} (${group.rows.length})`] });
    for (const row of group.rows) rows.push({ cells: columns.map((c) => excelCell(c, row.cells[c.key])) });
    if (group.title && hasSums) rows.push(sumRow('Cộng', group.rows, group.totals));
  }
  rows.push(sumRow(`Số dòng = ${all.length}`, all, report.totals));

  return {
    columns: columns.map((c) => ({
      header: c.title,
      group: c.group,
      width: c.width,
      align: isNumeric(c) ? 'right' : c.type === 'date' || c.center ? 'center' : undefined,
    })),
    rows,
  };
}
