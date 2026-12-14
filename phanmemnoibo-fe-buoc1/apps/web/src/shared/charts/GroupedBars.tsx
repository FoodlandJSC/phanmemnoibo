import { useState } from 'react';

export interface BarSeries {
  key: string;
  label: string;
  color: string;
  /** Mỗi phần tử ứng với một nhóm, cùng thứ tự với `categories`. */
  values: number[];
}

interface GroupedBarsProps {
  categories: { key: string; label: string }[];
  series: BarSeries[];
  /** Chữ trong ô rê chuột và bảng số. */
  format: (value: number) => string;
  /** Chữ ở trục đứng (ngắn). */
  formatTick: (value: number) => string;
  height?: number;
}

/** Bước chia trục tròn số: 1, 2, 5 × 10ⁿ. */
function niceStep(span: number): number {
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((step) => step >= raw) ?? raw;
}

/** Cột ghép theo nhóm, một trục, có số âm. Vẽ bằng CSS (không dùng thư viện biểu đồ). */
export function GroupedBars({ categories, series, format, formatTick, height = 220 }: GroupedBarsProps) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const all = series.flatMap((s) => s.values);
  const step = niceStep(Math.max(...all, 0) - Math.min(...all, 0) || 1);
  const max = Math.ceil(Math.max(...all, 0) / step) * step || step;
  const min = Math.floor(Math.min(...all, 0) / step) * step;
  const span = max - min;
  const ticks = Array.from({ length: Math.round(span / step) + 1 }, (_, i) => min + i * step);
  const at = (value: number) => ((value - min) / span) * 100;

  return (
    <div className="gbars">
      <div className="gbars-top">
        <ul className="gbars-legend">
          {series.map((s) => (
            <li key={s.key}>
              <i style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
        <button type="button" className="gbars-toggle" onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Xem biểu đồ' : 'Xem bảng số'}
        </button>
      </div>
      {asTable ? (
        <div className="gbars-table" style={{ height: height + 18 }}>
          <table className="dash-table">
            <thead>
              <tr>
                <th />
                {series.map((s) => (
                  <th key={s.key}>{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categories.map((c, i) => (
                <tr key={c.key}>
                  <td>{c.label}</td>
                  {series.map((s) => (
                    <td key={s.key}>{format(s.values[i] ?? 0)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="gbars-chart">
          <div className="gbars-axis" style={{ height }}>
            {ticks.map((t) => (
              <span key={t} style={{ bottom: `${at(t)}%` }}>
                {formatTick(t)}
              </span>
            ))}
          </div>
          <div className="gbars-body">
            <div className="gbars-plot" style={{ height }} onMouseLeave={() => setHover(null)}>
              {ticks.map((t) => (
                <div key={t} className={t === 0 ? 'gbars-grid gbars-zero' : 'gbars-grid'} style={{ bottom: `${at(t)}%` }} />
              ))}
              {categories.map((c, i) => (
                <div key={c.key} className="gbars-group" onMouseEnter={() => setHover(i)}>
                  {series.map((s) => {
                    const value = s.values[i] ?? 0;
                    return (
                      <div key={s.key} className="gbars-slot">
                        {value !== 0 && (
                          <div
                            className={value > 0 ? 'gbars-bar' : 'gbars-bar gbars-down'}
                            style={{ background: s.color, bottom: `${at(Math.min(value, 0))}%`, height: `${(Math.abs(value) / span) * 100}%` }}
                          />
                        )}
                      </div>
                    );
                  })}
                  {hover === i && (
                    <div className={i > categories.length / 2 ? 'gbars-tip gbars-tip-left' : 'gbars-tip'}>
                      <b>{c.label}</b>
                      {series.map((s) => (
                        <span key={s.key}>
                          <i style={{ background: s.color }} />
                          {s.label}: {format(s.values[i] ?? 0)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="gbars-labels">
              {categories.map((c) => (
                <span key={c.key}>{c.label}</span>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
