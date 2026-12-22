import { useState, type ReactNode } from 'react';

export interface LegendItem {
  label: string;
  color: string;
  /** Đường (biểu đồ đường) hay ô (cột). */
  kind?: 'bar' | 'line' | 'dashed';
}

export interface TableView {
  head: string[];
  rows: (string | number)[][];
}

interface ChartCardProps {
  title: string;
  /** Câu nói biểu đồ này cho biết điều gì, hoặc cách tính. */
  note?: ReactNode;
  legend?: LegendItem[];
  /** Bản bảng số của biểu đồ, cho ai không xem được màu hoặc muốn đọc số chính xác. */
  table?: TableView;
  wide?: boolean;
  children: ReactNode;
}

/** Khung một biểu đồ: tiêu đề, chú thích màu, nút chuyển sang bảng số. */
export function ChartCard({ title, note, legend, table, wide, children }: ChartCardProps) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={wide ? 'fa-card fa-card-wide' : 'fa-card'}>
      <header className="fa-card-head">
        <div>
          <h3>{title}</h3>
          {note && <p>{note}</p>}
        </div>
        {table && (
          <button type="button" className="fa-card-toggle" onClick={() => setAsTable(!asTable)}>
            {asTable ? 'Xem biểu đồ' : 'Xem bảng số'}
          </button>
        )}
      </header>
      {legend && legend.length > 1 && !asTable && (
        <ul className="fa-legend">
          {legend.map((item) => (
            <li key={item.label}>
              <i className={`fa-key fa-key-${item.kind ?? 'bar'}`} style={{ '--k': item.color } as React.CSSProperties} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
      {asTable && table ? (
        <div className="fa-table-wrap">
          <table className="dash-table">
            <thead>
              <tr>
                {table.head.map((h, i) => (
                  <th key={h} className={i > 0 ? 'num' : undefined}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} className={c > 0 ? 'num' : undefined}>
                      {typeof cell === 'number' ? cell.toLocaleString('vi-VN') : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </section>
  );
}
