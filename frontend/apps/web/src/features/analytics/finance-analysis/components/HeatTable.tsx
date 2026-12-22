import { compact, full } from '@/shared/charts/ec';
import { pct } from '../lib/common';

export const OTHER_KEY = '__other__';

export interface HeatAxis {
  key: string;
  label: string;
  revenue: number;
}
export interface HeatCell {
  row: string;
  col: string;
  revenue: number;
  quantity: number;
  customers: number;
  orders: number;
}

interface HeatTableProps {
  rows: HeatAxis[];
  cols: HeatAxis[];
  cells: HeatCell[];
  /** Bấm vào một ô (giao của một dòng và một cột); không gọi với dòng, cột "Khác". */
  onCell?: (row: HeatAxis, col: HeatAxis) => void;
  onRow?: (row: HeatAxis) => void;
  onCol?: (col: HeatAxis) => void;
}

const LOW = [232, 241, 252];
const HIGH = [13, 76, 156];
const mix = (t: number) => `rgb(${LOW.map((c, i) => Math.round(c + (HIGH[i]! - c) * t)).join(',')})`;

/**
 * Bảng nhiệt: mỗi dòng là một vùng miền hoặc kênh khách hàng, mỗi cột là một nhóm hàng; ô càng đậm càng nhiều doanh thu.
 * Ô ghi doanh thu và phần trăm trên tổng của dòng; tên dòng, tên cột, ô đều bấm được để xem chi tiết.
 */
export function HeatTable({ rows, cols, cells, onCell, onRow, onCol }: HeatTableProps) {
  const byKey = new Map(cells.map((c) => [`${c.row}\u0000${c.col}`, c]));
  // Dòng, cột "Khác" gộp nhiều thứ nên lớn bất thường; tính thang màu theo các ô còn lại.
  const scaled = cells.filter((c) => c.row !== OTHER_KEY && c.col !== OTHER_KEY).map((c) => c.revenue);
  const max = Math.max(...(scaled.length ? scaled : cells.map((c) => c.revenue)), 1);
  const rowTotal = new Map(rows.map((r) => [r.key, r.revenue]));

  return (
    <div className="fa-heat" role="table" aria-label="Doanh thu theo dòng và nhóm hàng">
      <table>
        <thead>
          <tr>
            <th className="fa-heat-corner" />
            {cols.map((col) => (
              <th key={col.key} scope="col">
                {onCol ? (
                  <button type="button" className="fa-heat-head fa-heat-click" title={`${col.label}: xem các mặt hàng`} onClick={() => onCol(col)}>
                    <span>{col.label}</span>
                    <small>{compact(col.revenue)}</small>
                  </button>
                ) : (
                  <div className="fa-heat-head">
                    <span>{col.label}</span>
                    <small>{compact(col.revenue)}</small>
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                {onRow && row.key !== OTHER_KEY ? (
                  <button type="button" className="fa-heat-row fa-heat-click" title={`${row.label}: xem khách hàng`} onClick={() => onRow(row)}>
                    <span>{row.label}</span>
                    <small>{compact(row.revenue)}</small>
                  </button>
                ) : (
                  <div className="fa-heat-row">
                    <span>{row.label}</span>
                    <small>{compact(row.revenue)}</small>
                  </div>
                )}
              </th>
              {cols.map((col) => {
                const cell = byKey.get(`${row.key}\u0000${col.key}`);
                if (!cell || cell.revenue <= 0) return <td key={col.key} className="fa-heat-empty" />;
                const t = Math.min(1, Math.sqrt(cell.revenue / max));
                const clickable = !!onCell && row.key !== OTHER_KEY && col.key !== OTHER_KEY && col.key !== '';
                const tip = `${row.label} · ${col.label}\nDoanh thu ${full(cell.revenue)} đ (${pct(rowTotal.get(row.key) ? cell.revenue / rowTotal.get(row.key)! : null, 0)} của dòng)\nSố lượng ${full(cell.quantity)}, ${full(cell.customers)} khách, ${full(cell.orders)} đơn`;
                const body = (
                  <>
                    <b>{compact(cell.revenue)}</b>
                    <small>{pct(rowTotal.get(row.key) ? cell.revenue / rowTotal.get(row.key)! : null, 0)}</small>
                  </>
                );
                return (
                  <td key={col.key}>
                    {clickable ? (
                      <button type="button" className="fa-heat-cell fa-heat-click" style={{ background: mix(t), color: t > 0.5 ? '#fff' : '#0f2f55' }} title={tip} onClick={() => onCell!(row, col)}>
                        {body}
                      </button>
                    ) : (
                      <div className="fa-heat-cell" style={{ background: mix(t), color: t > 0.5 ? '#fff' : '#0f2f55' }} title={tip}>
                        {body}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="fa-heat-scale" aria-hidden>
        <span>Ít</span>
        <i style={{ background: `linear-gradient(90deg, ${mix(0)}, ${mix(0.5)}, ${mix(1)})` }} />
        <span>Nhiều doanh thu</span>
      </div>
    </div>
  );
}
