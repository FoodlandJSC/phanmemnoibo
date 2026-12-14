import type { ReportColumn, ReportGroup, ReportParent, ReportRow, TableReport } from '@foodland/shared';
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

const quote = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;

/** CSV giữ số thô để Excel tính tiếp được. */
export function reportCsv(report: TableReport, groups: ReportGroup[]): string {
  const { columns } = report;
  const raw = (column: ReportColumn, value: string | number | null | undefined) => (isNumeric(column) ? (value ?? '') : cellText(column, value));
  const line = (values: (string | number)[]) => values.map(quote).join(',');
  const sumLine = (label: string, rows: ReportRow[]) => {
    const totals = totalsOf(columns, rows);
    const at = columns.findIndex((c) => !c.sum);
    return line(columns.map((c, i) => (c.sum ? totals[c.key]! : i === at ? label : '')));
  };
  const lines = [line(columns.map((c) => (c.group ? `${c.group} - ${c.title}` : c.title)))];
  let previous: ReportParent[] = [];
  for (const group of groups) {
    const parents = parentsOf(group);
    parents.forEach((parent, depth) => {
      if (previous[depth]?.id !== parent.id) lines.push(line([parent.title]));
    });
    previous = parents;
    if (group.title) lines.push(line([group.title]));
    for (const row of group.rows) lines.push(line(columns.map((c) => raw(c, row.cells[c.key]))));
    if (group.title && columns.some((c) => c.sum)) lines.push(sumLine('Cộng', group.rows));
  }
  if (columns.some((c) => c.sum)) lines.push(sumLine('Tổng cộng', groups.flatMap((g) => g.rows)));
  return lines.join('\r\n');
}
