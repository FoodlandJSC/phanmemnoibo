import { useState } from 'react';
import type { ReportColumn, ReportDetail, ReportGroup, ReportParent, ReportRow } from '@foodland/shared';
import { Modal } from '@/shared/ui';
import { cellText, isNumeric, parentsOf, totalsOf, type ReportFilters } from '../config/table';

interface ReportTableProps {
  columns: ReportColumn[];
  groups: ReportGroup[];
  filters: ReportFilters;
  onFilter: (key: string, value: string) => void;
  onOpen: (row: ReportRow) => void;
  /** Số ghi đè ở dòng tổng. */
  totals?: Record<string, number>;
}

/** Lớp CSS của một ô theo kiểu cột. */
export const cellClass = (column: ReportColumn, value?: string | number | null) =>
  isNumeric(column)
    ? column.parens && Number(value) < 0
      ? 'num report-minus'
      : 'num'
    : column.type === 'date' || column.center
      ? 'center'
      : column.long
        ? 'long'
        : undefined;

/** Tiêu đề tầng trên: gộp các cột liền nhau cùng `group`; cột không có nhóm chiếm cả hai tầng. */
export function groupHeaders(columns: ReportColumn[]) {
  const spans: { title: string; grouped: boolean; span: number; key: string }[] = [];
  for (const column of columns) {
    const last = spans[spans.length - 1];
    if (column.group && last?.grouped && last.title === column.group) last.span += 1;
    else spans.push({ title: column.group ?? column.title, grouped: !!column.group, span: 1, key: column.key });
  }
  return spans;
}

/**
 * Bảng báo cáo: tiêu đề hai tầng, hàng lọc theo cột, nhóm có dòng cộng và dòng tổng. Không dùng AG Grid vì bản
 * Community không nhóm hàng, và báo cáo còn phải in được.
 */
export function ReportTable({ columns, groups, filters, onFilter, onOpen, totals: grandTotals }: ReportTableProps) {
  const twoLevels = columns.some((c) => c.group);
  const hasSums = columns.some((c) => c.sum);
  const labelAt = columns.findIndex((c) => !c.sum);
  const rows = groups.flatMap((g) => g.rows);
  // Hộp "Xem chi tiết" của dòng có `detail`.
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const width = columns.reduce((total, c) => total + (c.width ?? 120), 0);

  // Số ghi đè (tồn cuối) là của cả nhóm nên đang lọc cột thì không dùng.
  const filtered = Object.values(filters).some((v) => v.trim());

  const sumRow = (key: string, className: string, label: string, of: ReportRow[], given?: Record<string, number>) => {
    const totals: Record<string, number> = { ...totalsOf(columns, of), ...(filtered ? {} : given) };
    return (
      <tr key={key} className={className}>
        {columns.map((c, i) => (
          <td key={c.key} className={cellClass(c, totals[c.key])}>
            {c.key in totals ? cellText(c, totals[c.key]) : i === labelAt ? label : ''}
          </td>
        ))}
      </tr>
    );
  };

  /** Dòng của nhóm cấp trên: tên chiếm các cột trước cột số đầu tiên. `depth` 0 là cấp ngoài cùng. */
  const parentRow = (parent: ReportParent, depth: number) => {
    const of = groups.filter((g) => parentsOf(g).some((p) => p.id === parent.id)).flatMap((g) => g.rows);
    const totals: Record<string, number> = { ...totalsOf(columns, of), ...(filtered ? {} : parent.totals) };
    const first = columns.findIndex((c) => c.key in totals);
    const span = first < 0 ? columns.length : first;
    return (
      <tr key={parent.id} className="report-group report-parent">
        <td colSpan={span}>
          <span style={depth ? { paddingLeft: depth * 18 } : undefined}>{parent.title}</span>
        </td>
        {columns.slice(span).map((c) => (
          <td key={c.key} className={cellClass(c, totals[c.key])}>
            {c.key in totals ? cellText(c, totals[c.key]) : ''}
          </td>
        ))}
      </tr>
    );
  };

  return (
    <>
    <table className={columns.length > 18 ? 'report-table report-table-wide' : 'report-table'} style={{ width }}>
      <colgroup>
        {columns.map((c) => (
          <col key={c.key} style={{ width: c.width ?? 120 }} />
        ))}
      </colgroup>
      <thead>
        {twoLevels && (
          <tr>
            {groupHeaders(columns).map((g) => (
              <th key={g.key} colSpan={g.span} rowSpan={g.grouped ? 1 : 2}>
                {g.title}
              </th>
            ))}
          </tr>
        )}
        <tr>
          {columns
            .filter((c) => !twoLevels || c.group)
            .map((c) => (
              <th key={c.key}>{c.title}</th>
            ))}
        </tr>
        <tr className="report-filter">
          {columns.map((c) => (
            <th key={c.key}>
              <input aria-label={`Lọc ${c.title}`} value={filters[c.key] ?? ''} onChange={(e) => onFilter(c.key, e.target.value)} />
            </th>
          ))}
        </tr>
      </thead>
      {groups.map((group, index) => (
        <tbody key={group.id}>
          {parentsOf(group).map((parent, depth) => (index > 0 && parentsOf(groups[index - 1]!)[depth]?.id === parent.id ? null : parentRow(parent, depth)))}
          {group.title && (
            <tr className="report-group">
              <td colSpan={columns.length}>
                <span>
                  {group.title} ({group.rows.length})
                </span>
              </td>
            </tr>
          )}
          {group.rows.map((row) => (
            <tr key={row.id} className={row.strong ? 'report-strong' : undefined}>
              {columns.map((c) => {
                const text = cellText(c, row.cells[c.key]);
                return (
                  <td key={c.key} className={cellClass(c, row.cells[c.key])}>
                    {c.link && row.doc && text ? (
                      <button type="button" className="report-link" onClick={() => onOpen(row)}>
                        {text}
                      </button>
                    ) : c.detail && row.detail ? (
                      <button type="button" className="report-link" onClick={() => setDetail(row.detail!)}>
                        Xem chi tiết
                      </button>
                    ) : (
                      text
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
          {group.title && hasSums && sumRow('sum', 'report-subtotal', 'Cộng', group.rows, group.totals)}
        </tbody>
      ))}
      <tfoot>{sumRow('total', 'report-total', `Số dòng = ${rows.length}`, rows, grandTotals)}</tfoot>
    </table>
    <Modal open={!!detail} width={900} title={detail?.title} footer={null} onCancel={() => setDetail(null)}>
      {detail && (
        <table className="report-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              {detail.columns.map((c) => (
                <th key={c.key}>{c.title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {detail.rows.map((row) => (
              <tr key={row.id}>
                {detail.columns.map((c) => (
                  <td key={c.key} className={cellClass(c, row.cells[c.key])}>
                    {cellText(c, row.cells[c.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
    </>
  );
}
