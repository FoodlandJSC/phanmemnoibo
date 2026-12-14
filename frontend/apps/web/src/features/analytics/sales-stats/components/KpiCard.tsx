import type { ReactNode } from 'react';

/** Tăng giảm so với kỳ so sánh: phần trăm, hoặc "Mới" khi kỳ so sánh chưa có. `against` là cách gọi kỳ đó, như "kỳ liền trước". */
export function deltaOf(current: number, previous: number, against = 'kỳ so sánh'): { text: string; tone: 'up' | 'down' | 'flat' } | null {
  if (previous === 0) return current > 0 ? { text: `Mới so với ${against}`, tone: 'up' } : null;
  const percent = ((current - previous) / Math.abs(previous)) * 100;
  const text = `${percent > 0 ? '▲' : percent < 0 ? '▼' : ''} ${Math.abs(percent).toFixed(1).replace('.', ',')}% so với ${against}`.trim();
  return { text, tone: percent > 0 ? 'up' : percent < 0 ? 'down' : 'flat' };
}

interface KpiCardProps {
  label: string;
  value: ReactNode;
  /** Dòng nhỏ phía dưới (tăng giảm, giải thích). */
  note?: ReactNode;
  tone?: 'up' | 'down' | 'flat';
  onClick?: () => void;
}

/** Ô số liệu đầu trang thống kê, cùng kiểu với ô đếm của Tồn kho. */
export function KpiCard({ label, value, note, tone, onClick }: KpiCardProps) {
  const body = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      {note !== undefined && <small className={tone ? `kpi-note kpi-${tone}` : 'kpi-note'}>{note}</small>}
    </>
  );
  return onClick ? (
    <button type="button" className="stock-card kpi-card" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="stock-card kpi-card">{body}</div>
  );
}
