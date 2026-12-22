import type { ReactNode } from 'react';

interface StatTileProps {
  label: string;
  value: ReactNode;
  /** Thay đổi so với kỳ so sánh: chữ ▲ ▼ kèm phần trăm; màu theo việc tăng là tốt hay xấu. */
  delta?: { text: string; good: boolean | null } | null;
  /** Giải thích ngắn dưới số. */
  note?: ReactNode;
  /** Đường xu hướng nhỏ, một giá trị mỗi kỳ (tháng). */
  trend?: number[];
  onClick?: () => void;
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 96;
  const h = 28;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - ((v - min) / span) * (h - 6)}`);
  const last = points[points.length - 1]!.split(',');
  return (
    <svg className="fa-spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden>
      <polyline points={points.join(' ')} fill="none" stroke="#bcc2c9" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="4" fill="#257de0" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}

/** Ô số liệu đầu trang: nhãn, số lớn, thay đổi so với kỳ so sánh, đường xu hướng. */
export function StatTile({ label, value, delta, note, trend, onClick }: StatTileProps) {
  const body = (
    <>
      <span className="fa-tile-label">{label}</span>
      <strong className="fa-tile-value">{value}</strong>
      <span className="fa-tile-foot">
        <span>
          {delta && <em className={delta.good === null ? 'fa-delta' : delta.good ? 'fa-delta fa-delta-good' : 'fa-delta fa-delta-bad'}>{delta.text}</em>}
          {note && <small>{note}</small>}
        </span>
        {trend && <Sparkline values={trend} />}
      </span>
    </>
  );
  return onClick ? (
    <button type="button" className="fa-tile fa-tile-click" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="fa-tile">{body}</div>
  );
}
