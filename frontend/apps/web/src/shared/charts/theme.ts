import type { ChartOption } from './echarts';

/**
 * Bảng màu biểu đồ đã kiểm bằng bộ kiểm tra mù màu (validate_palette, 4 màu đầu: chênh lệch liền kề ≥ 11,8 với mù màu).
 * Thứ tự là cố định: màu theo đối tượng, không theo thứ hạng. Chữ luôn dùng màu chữ, không dùng màu của dữ liệu.
 */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'] as const;
/** Kỳ so sánh, phần làm nền: xám nhạt để kỳ đang xem nổi lên. */
export const COMPARE = '#bcc2c9';
/** Tăng (xanh dương) và giảm (đỏ): hai cực đối lập, giữa là xám. */
export const UP = '#257de0';
export const DOWN = '#ec4647';
/** Thang một màu, nhạt sang đậm, cho độ lớn (bản đồ nhiệt). */
export const SEQUENTIAL = ['#e8f1fd', '#b6d5f8', '#84b9f3', '#519ced', '#257de0', '#1b64be', '#0e3d7e'];

export const INK = {
  primary: '#1f2d27',
  secondary: '#5b6e63',
  grid: '#e7ece9',
  axis: '#c5cec8',
  surface: '#ffffff',
};

const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export { esc };

/** Số tiền rút gọn cho trục và nhãn: 1,2 tỷ, 850 tr, 12.000. */
export function compact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tỷ`;
  if (abs >= 1e6) return `${(value / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: abs >= 1e8 ? 0 : 1 })} tr`;
  return value.toLocaleString('vi-VN', { maximumFractionDigits: 0 });
}

export const full = (value: number) => Math.round(value).toLocaleString('vi-VN');

const AXIS_TEXT = { color: INK.secondary, fontSize: 12 };
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Cấu hình chung: chữ, lưới và lề; từng biểu đồ ghép thêm trục và dữ liệu của mình. */
export function baseOption(grid: Partial<NonNullable<ChartOption['grid']>> = {}): ChartOption {
  return {
    animationDuration: 300,
    textStyle: { fontFamily: FONT, color: INK.secondary },
    grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true, ...grid } as ChartOption['grid'],
  };
}

export const valueAxis = (formatter: (v: number) => string = compact): NonNullable<ChartOption['yAxis']> => ({
  type: 'value',
  axisLabel: { ...AXIS_TEXT, formatter, hideOverlap: true },
  splitLine: { lineStyle: { color: INK.grid, width: 1, type: 'solid' } },
  axisLine: { show: false },
  axisTick: { show: false },
});

export const categoryAxis = (labels: string[], extra: object = {}): NonNullable<ChartOption['xAxis']> => ({
  type: 'category',
  data: labels,
  axisLabel: { ...AXIS_TEXT, hideOverlap: true },
  axisLine: { lineStyle: { color: INK.axis, width: 1 } },
  axisTick: { show: false },
  ...extra,
});

export const tooltipBox = (trigger: 'axis' | 'item', extra: object = {}): ChartOption['tooltip'] => ({
  trigger,
  confine: true,
  backgroundColor: INK.surface,
  borderColor: '#d9e5dd',
  borderWidth: 1,
  padding: [8, 12],
  textStyle: { color: INK.primary, fontSize: 12 },
  extraCssText: 'box-shadow:0 4px 14px rgba(20,40,30,.12);border-radius:8px;',
  ...(trigger === 'axis' ? { axisPointer: { type: 'line', lineStyle: { color: INK.axis, width: 1, type: 'solid' } } } : {}),
  ...extra,
}) as ChartOption['tooltip'];

export interface TipRow {
  name: string;
  value: string;
  /** Màu của đối tượng: vạch ngắn đứng trước tên. */
  color?: string;
  dashed?: boolean;
}

/** Hộp rê chuột: giá trị đậm đứng trước, tên đối tượng mờ hơn, vạch màu thay cho ô vuông. Mọi chữ đều được thoát ký tự. */
export function tipHtml(title: string, rows: TipRow[], footer?: string): string {
  const key = (r: TipRow) =>
    r.color ? `<span style="display:inline-block;width:12px;height:0;border-top:2px ${r.dashed ? 'dashed' : 'solid'} ${r.color};margin-right:8px;vertical-align:middle"></span>` : '';
  return (
    `<div style="min-width:170px"><div style="color:${INK.secondary};margin-bottom:4px">${esc(title)}</div>` +
    rows
      .map(
        (r) =>
          `<div style="display:flex;justify-content:space-between;gap:18px;line-height:20px"><span style="color:${INK.secondary}">${key(r)}${esc(r.name)}</span><b style="color:${INK.primary}">${esc(r.value)}</b></div>`,
      )
      .join('') +
    (footer ? `<div style="margin-top:4px;color:${INK.secondary}">${esc(footer)}</div>` : '') +
    '</div>'
  );
}
