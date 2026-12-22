import { useState } from 'react';

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
  /** Cột (mặc định) hoặc đường. */
  kind?: 'bar' | 'line';
}

interface Props {
  title: string;
  labels: string[];
  series: ChartSeries[];
  unit?: string;
  height?: number;
  format?: (value: number) => string;
}

const W = 560;
const PAD = { l: 38, r: 8, t: 8, b: 20 };

/** Biểu đồ SVG gọn: một trục, cột hoặc đường mảnh, có chú giải và tooltip khi rê chuột. */
export function MiniChart({ title, labels, series, unit = '', height = 150, format = (v) => String(Math.round(v * 10) / 10) }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const nice = (() => {
    const pow = 10 ** Math.floor(Math.log10(max));
    const f = max / pow;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
  })();
  const innerW = W - PAD.l - PAD.r;
  const innerH = height - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => PAD.t + innerH - (v / nice) * innerH;
  const barW = Math.max(1.5, (innerW / Math.max(n, 1)) * 0.62);
  const ticks = [0, nice / 2, nice];

  return (
    <div style={{ background: '#fff', border: '1px solid var(--fl-border)', borderRadius: 6, padding: '8px 10px' }}>
      <div>
        <strong style={{ fontSize: 12 }}>{title}</strong>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 12px', fontSize: 11, color: 'var(--fl-muted)', margin: '2px 0' }}>
          {series.map((s) => (
            <span key={s.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <i style={{ width: 10, height: s.kind === 'line' ? 2 : 8, background: s.color, display: 'inline-block', borderRadius: 1 }} />
              {s.name}
            </span>
          ))}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${height}`} width="100%" role="img" aria-label={title} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#e4ece7" strokeWidth={1} />
            <text x={PAD.l - 4} y={y(t) + 3} fontSize={10} textAnchor="end" fill="#5b6e63">{format(t)}{unit}</text>
          </g>
        ))}
        {[0, Math.floor((n - 1) / 2), n - 1].filter((i, k, a) => i >= 0 && a.indexOf(i) === k).map((i) => (
          <text key={i} x={x(i)} y={height - 5} fontSize={10} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fill="#5b6e63">{labels[i]}</text>
        ))}
        {series.map((s) =>
          s.kind === 'line' ? (
            <polyline key={s.name} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
          ) : (
            s.values.map((v, i) => v > 0 && <rect key={`${s.name}${i}`} x={x(i) - barW / 2} y={y(v)} width={barW} height={Math.max(1, PAD.t + innerH - y(v))} rx={1.5} fill={s.color} opacity={hover === null || hover === i ? 1 : 0.55} />)
          ),
        )}
        {labels.map((_, i) => (
          <rect key={i} x={x(i) - innerW / n / 2} y={PAD.t} width={innerW / n} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} />
        ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + innerH} stroke="#5b6e63" strokeDasharray="3 3" strokeWidth={1} />
            <foreignObject x={Math.min(Math.max(x(hover) - 70, 0), W - 140)} y={0} width={140} height={20 + series.length * 14}>
              <div style={{ background: '#1f2d27', color: '#fff', fontSize: 10, padding: '3px 6px', borderRadius: 4, lineHeight: '14px' }}>
                <div>{labels[hover]}</div>
                {series.map((s) => (
                  <div key={s.name}>{s.name}: <b>{format(s.values[hover] ?? 0)}{unit}</b></div>
                ))}
              </div>
            </foreignObject>
          </g>
        )}
      </svg>
    </div>
  );
}
