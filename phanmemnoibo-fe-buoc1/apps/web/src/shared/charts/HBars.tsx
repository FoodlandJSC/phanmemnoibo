export interface HBar {
  key: string;
  label: string;
  value: number;
}

interface HBarsProps {
  bars: HBar[];
  format: (value: number) => string;
  /** Mẫu số của tỷ lệ %; mặc định là tổng các cột. */
  total?: number;
}

/** Danh sách thanh ngang: nhãn, thanh, giá trị và tỷ lệ %. Vẽ bằng CSS. */
export function HBars({ bars, format, total }: HBarsProps) {
  const max = Math.max(...bars.map((b) => b.value), 1);
  const base = total ?? bars.reduce((sum, b) => sum + Math.max(b.value, 0), 0);
  if (bars.length === 0) return <p className="hbars-empty">Không có dữ liệu</p>;
  return (
    <ul className="hbars">
      {bars.map((bar) => (
        <li key={bar.key} title={`${bar.label}: ${format(bar.value)}`}>
          <span className="hbar-label">{bar.label}</span>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(Math.max(bar.value, 0) / max) * 100}%` }} />
          </div>
          <span className="hbar-value">{format(bar.value)}</span>
          <span className="hbar-share">{base > 0 ? `${Math.round((bar.value / base) * 100)}%` : ''}</span>
        </li>
      ))}
    </ul>
  );
}
