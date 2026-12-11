export interface TrendBarPoint {
  key: string;
  label: string;
  value: number;
}

interface TrendBarsProps {
  points: TrendBarPoint[];
  /** Chữ hiện khi rê chuột vào cột. */
  format: (value: number) => string;
  height?: number;
}

/** Biểu đồ cột theo thời gian, vẽ bằng CSS (không dùng thư viện biểu đồ). */
export function TrendBars({ points, format, height = 150 }: TrendBarsProps) {
  const max = Math.max(...points.map((p) => p.value), 1);
  // Nhiều cột thì chỉ ghi nhãn một số cột để khỏi chồng chữ.
  const every = Math.ceil(points.length / 14);
  return (
    <div className="trend-bars" style={{ height }}>
      {points.map((point, index) => (
        <div key={point.key} className="trend-bar-col" title={`${point.label}: ${format(point.value)}`}>
          <div className="trend-bar-track">
            <div className="trend-bar" style={{ height: `${Math.max((Math.max(point.value, 0) / max) * 100, point.value > 0 ? 2 : 0)}%` }} />
          </div>
          <span className="trend-bar-label">{index % every === 0 ? point.label : ''}</span>
        </div>
      ))}
    </div>
  );
}
