import { useMemo } from 'react';
import { ChartCard, COMPARE, DOWN, EChart, SERIES, compact, full } from '@/shared/charts/ec';
import type { TableView } from '@/shared/charts/ec';
import { pct } from '../lib/common';
import { donut, rankedBars } from '../lib/options';

export interface ShareItem {
  key: string;
  name: string;
  value: number;
  /** Nội dung hộp rê chuột (đã dựng bằng `tipHtml`). */
  tip: string;
  /** Màu riêng của cung tròn (ví dụ màu trạng thái); bỏ trống thì lấy bảng màu theo thứ tự. */
  color?: string;
}

interface ShareCardProps {
  title: string;
  note: string;
  /** Tên chỉ tiêu ghi giữa vòng tròn: "Lợi nhuận", "Doanh thu"... */
  unit: string;
  /** Toàn bộ mục, giá trị dương, đã xếp từ lớn đến nhỏ. */
  items: ShareItem[];
  /** Có thì bấm vào cung, thanh hoặc tên trong danh sách sẽ gọi. */
  onPick?: (item: ShareItem) => void;
  /** Bảng số đủ mọi mục (không cắt ở top). */
  table: TableView;
  dim?: boolean;
  barColor?: string;
  /** Số mục ở biểu đồ thanh (top). */
  top?: number;
  /** Thanh xếp hạng dùng danh sách khác với vòng tròn (ví dụ vòng tròn chia theo mức biên, thanh là các mặt hàng lỗ). */
  barItems?: ShareItem[];
  /** Tiêu đề thay cho "Top N trong M, chiếm X%". */
  barsTitle?: string;
  /** Thanh có cả giá trị âm (đỏ) và dương. */
  diverging?: boolean;
  /** Bấm vào thanh làm gì; `null` là không làm gì. Bỏ trống thì như `onPick`. */
  onPickBar?: ((item: ShareItem) => void) | null;
  /** Chữ giữa vòng tròn thay cho tổng. */
  center?: { value: string; label: string };
}

const SLICES = 7;
const REST_KEY = '__rest__';

/**
 * Một nhóm số liệu xem hai cách: vòng tròn cho thấy cơ cấu (mỗi mục chiếm bao nhiêu phần trăm, 7 mục lớn nhất và phần "Khác"),
 * thanh ngang cho thấy top đứng đầu. Bảng số ở nút "Xem bảng số" có đủ mọi mục.
 */
export function ShareCard({
  title,
  note,
  unit,
  items,
  onPick,
  table,
  dim,
  barColor,
  top,
  barItems,
  barsTitle,
  diverging,
  onPickBar,
  center,
}: ShareCardProps) {
  const total = useMemo(() => items.reduce((sum, i) => sum + i.value, 0), [items]);
  const slices = useMemo(() => {
    const head = items.slice(0, SLICES).map((i, index) => ({ ...i, color: i.color ?? SERIES[index]! }));
    const rest = items.slice(SLICES);
    const restValue = rest.reduce((sum, i) => sum + i.value, 0);
    const tail =
      rest.length > 0
        ? [
            {
              key: REST_KEY,
              name: `Khác (${full(rest.length)} mục)`,
              value: restValue,
              tip: '',
              color: COMPARE,
            },
          ]
        : [];
    return [...head, ...tail];
  }, [items]);
  const bars = (barItems ?? items).slice(0, top ?? 10);
  const topShare = total > 0 ? bars.reduce((sum, i) => sum + i.value, 0) / total : 0;
  const barPick = onPickBar === undefined ? onPick : (onPickBar ?? undefined);

  const tipOf = (s: (typeof slices)[number]) =>
    s.key === REST_KEY
      ? `<div style="min-width:170px"><div>${s.name}</div><div style="display:flex;justify-content:space-between;gap:18px"><span>${unit}</span><b>${full(s.value)}</b></div><div>Các mục nhỏ hơn, xem ở bảng số</div></div>`
      : s.tip;
  const pick = (key: string) => {
    const item = items.find((i) => i.key === key);
    if (item && onPick) onPick(item);
  };

  return (
    <ChartCard wide title={title} note={note} table={table}>
      <div className="fa-split">
        <div className="fa-share">
          <h4>Cơ cấu {unit.toLowerCase()}</h4>
          <div className="fa-donut">
            <EChart
              ariaLabel={`Cơ cấu ${unit.toLowerCase()}: ${title}`}
              height={220}
              dim={dim}
              onSelect={({ dataIndex }) => slices[dataIndex] && pick(slices[dataIndex]!.key)}
              option={donut(slices, slices.map(tipOf))}
            />
            <div className="fa-donut-center">
              <strong>{center?.value ?? compact(total)}</strong>
              <span>{center?.label ?? unit}</span>
            </div>
          </div>
          <ul className="fa-share-list">
            {slices.map((s) => (
              <li
                key={s.key}
                className={s.key !== REST_KEY && onPick ? 'fa-share-click' : undefined}
                onClick={() => s.key !== REST_KEY && pick(s.key)}
              >
                <i style={{ background: s.color }} />
                <span title={s.name}>{s.name}</span>
                <b>{pct(total > 0 ? s.value / total : null)}</b>
                <em>{compact(s.value)}</em>
              </li>
            ))}
          </ul>
        </div>
        <div className="fa-top">
          <h4>
            {barsTitle ?? `Top ${bars.length} trong ${full(items.length)}, chiếm ${pct(topShare, 0)}`}
          </h4>
          <EChart
            ariaLabel={`Top ${bars.length}: ${title}`}
            height={Math.max(240, bars.length * 30 + 24)}
            dim={dim}
            onSelect={
              barPick ? ({ dataIndex }) => bars[dataIndex] && barPick(bars[dataIndex]!) : undefined
            }
            option={rankedBars({
              labels: bars.map((b) => b.name),
              values: bars.map((b) => b.value),
              tips: bars.map((b) => b.tip),
              ...(barColor ? { color: barColor } : {}),
              ...(diverging ? { negative: DOWN, diverging: true, format: (v: number) => `${v > 0 ? '+' : ''}${compact(v)}` } : {}),
            })}
          />
        </div>
      </div>
    </ChartCard>
  );
}
