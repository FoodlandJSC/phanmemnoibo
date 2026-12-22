import { baseOption, categoryAxis, compact, full, INK, SEQUENTIAL, SERIES, tipHtml, tooltipBox, valueAxis, type ChartOption, type TipRow } from '@/shared/charts/ec';

const WHITE_RING = { borderColor: INK.surface, borderWidth: 2 };
const truncate = (text: string, max = 22) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

interface RankedOptions {
  labels: string[];
  values: number[];
  /** Nội dung hộp rê chuột của từng thanh (đã dựng bằng `tipHtml`). */
  tips: string[];
  color?: string;
  /** Màu của thanh âm (khi là tăng giảm). */
  negative?: string;
  format?: (value: number) => string;
  /** Số âm, dương cùng hiện: nhãn tên nằm sát mép trái thay vì sát đường 0. */
  diverging?: boolean;
}

/** Thanh ngang xếp hạng: một màu, số nằm ở đầu thanh, một trục; tên dài được cắt bớt (đủ tên trong hộp rê chuột). */
export function rankedBars({ labels, values, tips, color = SERIES[0], negative, format = compact, diverging }: RankedOptions): ChartOption {
  return {
    ...baseOption({ left: 8, right: 76, top: 4, bottom: 4 }),
    tooltip: { ...(tooltipBox('item') as object), formatter: (p: unknown) => tips[(p as { dataIndex: number }).dataIndex] ?? '' } as ChartOption['tooltip'],
    xAxis: valueAxis(format),
    yAxis: categoryAxis(labels.map((l) => truncate(l)), {
      inverse: true,
      triggerEvent: true,
      axisLabel: { color: INK.primary, fontSize: 12, hideOverlap: false },
      axisLine: { show: diverging ? false : true, onZero: false, lineStyle: { color: INK.axis } },
    }),
    series: [
      {
        type: 'bar',
        barMaxWidth: 16,
        data: values.map((v) => ({ value: v, itemStyle: { color: v < 0 && negative ? negative : color, borderRadius: v < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0] } })),
        label: {
          show: true,
          position: 'right',
          color: INK.primary,
          fontSize: 12,
          formatter: (p: { value?: unknown }) => format(Number(p.value)),
        },
      },
    ],
  } as ChartOption;
}

export interface TimeSeries {
  name: string;
  color: string;
  type: 'bar' | 'line';
  data: (number | null)[];
  /** Hiện số ở điểm cuối (đường) hoặc đầu cột. */
  endLabel?: boolean;
}

interface SeriesOptions {
  labels: string[];
  /** Tiêu đề hộp rê chuột của từng mốc (tháng đầy đủ). */
  titles: string[];
  series: TimeSeries[];
  format?: (value: number) => string;
  axisFormat?: (value: number) => string;
  /** Đường chuẩn nằm ngang: tên và giá trị (nét đứt). */
  reference?: { name: string; value: number };
  stack?: boolean;
}

/** Cột và đường theo mốc thời gian, cùng một trục; rê chuột ra đủ mọi chuỗi tại mốc đó. */
export function timeSeries({ labels, titles, series, format = full, axisFormat = compact, reference, stack }: SeriesOptions): ChartOption {
  const hasBars = series.some((s) => s.type === 'bar');
  return {
    ...baseOption({ left: 8, right: 24, top: 16, bottom: 8 }),
    tooltip: {
      ...(tooltipBox('axis') as object),
      formatter: (params: unknown) => {
        const list = params as { seriesName: string; value: number | null; color: string; seriesType: string; dataIndex: number }[];
        const rows: TipRow[] = list.filter((p) => p.value !== null && p.value !== undefined).map((p) => ({ name: p.seriesName, value: format(Number(p.value)), color: p.color }));
        return tipHtml(titles[list[0]?.dataIndex ?? 0] ?? '', rows);
      },
    } as ChartOption['tooltip'],
    xAxis: categoryAxis(labels),
    yAxis: valueAxis(axisFormat),
    series: series.map((s, index) =>
      s.type === 'bar'
        ? {
            name: s.name,
            type: 'bar' as const,
            data: s.data,
            barMaxWidth: 24,
            barGap: '10%',
            ...(stack ? { stack: 'total' } : {}),
            itemStyle: { color: s.color, borderRadius: [4, 4, 0, 0], borderColor: INK.surface, borderWidth: 1 },
            emphasis: { itemStyle: { color: s.color, opacity: 0.85 } },
          }
        : {
            name: s.name,
            type: 'line' as const,
            data: s.data,
            smooth: false,
            symbol: 'circle',
            symbolSize: 8,
            showSymbol: labels.length <= 14,
            itemStyle: { color: s.color, ...WHITE_RING },
            lineStyle: { color: s.color, width: 2, cap: 'round', join: 'round' },
            z: 3 + index,
            ...(reference && index === series.findIndex((x) => x.type === 'line')
              ? {
                  markLine: {
                    silent: true,
                    symbol: 'none',
                    lineStyle: { color: INK.secondary, width: 1.5, type: [6, 4] as unknown as 'dashed' },
                    label: { color: INK.secondary, fontSize: 12, position: 'insideEndTop', formatter: () => (reference.value === 0 ? reference.name : `${reference.name} ${format(reference.value)}`) },
                    data: [{ yAxis: reference.value }],
                  },
                }
              : {}),
          },
    ),
    ...(hasBars ? {} : {}),
  } as ChartOption;
}

interface PairedOptions {
  categories: string[];
  current: number[];
  previous: number[];
  currentName: string;
  previousName: string;
  format?: (value: number) => string;
}

/** Hai cột cạnh nhau cho mỗi mục: kỳ này (xanh) nổi lên, kỳ so sánh (xám) làm nền. Chỉ ghi số ở đầu cột vì ít cột. */
export function pairedBars({ categories, current, previous, currentName, previousName, format = compact }: PairedOptions): ChartOption {
  const label = { show: true, position: 'top' as const, color: INK.primary, fontSize: 12, formatter: (p: { value?: unknown }) => format(Number(p.value)) };
  return {
    ...baseOption({ left: 8, right: 16, top: 28, bottom: 8 }),
    tooltip: {
      ...(tooltipBox('axis') as object),
      axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,140,130,0.08)' } },
      formatter: (params: unknown) => {
        const list = params as { seriesName: string; value: number; color: string; dataIndex: number }[];
        return tipHtml(categories[list[0]?.dataIndex ?? 0] ?? '', list.map((p) => ({ name: p.seriesName, value: full(p.value), color: p.color })));
      },
    } as ChartOption['tooltip'],
    xAxis: categoryAxis(categories),
    yAxis: valueAxis(compact),
    series: [
      { name: currentName, type: 'bar', data: current, barMaxWidth: 24, barGap: '35%', itemStyle: { color: SERIES[0], borderRadius: [4, 4, 0, 0] }, label },
      { name: previousName, type: 'bar', data: previous, barMaxWidth: 24, itemStyle: { color: '#bcc2c9', borderRadius: [4, 4, 0, 0] }, label },
    ],
  } as ChartOption;
}

interface ColumnOptions {
  labels: string[];
  values: number[];
  /** Màu từng cột (ví dụ tuổi nợ: càng quá hạn càng đậm). */
  colors: string[];
  tips: string[];
  format?: (value: number) => string;
}

/** Cột đứng, mỗi cột một màu cố định theo ý nghĩa; số ghi ở đầu cột. */
export function columnBars({ labels, values, colors, tips, format = compact }: ColumnOptions): ChartOption {
  return {
    ...baseOption({ left: 8, right: 16, top: 28, bottom: 8 }),
    tooltip: { ...(tooltipBox('item') as object), formatter: (p: unknown) => tips[(p as { dataIndex: number }).dataIndex] ?? '' } as ChartOption['tooltip'],
    xAxis: categoryAxis(labels, { axisLabel: { color: INK.secondary, fontSize: 12, hideOverlap: false, interval: 0 } }),
    yAxis: valueAxis(format),
    series: [
      {
        type: 'bar',
        barMaxWidth: 36,
        data: values.map((v, i) => ({ value: v, itemStyle: { color: colors[i], borderRadius: [4, 4, 0, 0] } })),
        label: { show: true, position: 'top', color: INK.primary, fontSize: 12, formatter: (p: { value?: unknown }) => (Number(p.value) > 0 ? format(Number(p.value)) : '') },
      },
    ],
  } as ChartOption;
}

interface HeatmapOptions {
  rows: string[];
  cols: string[];
  /** [chỉ số cột, chỉ số dòng, giá trị]. */
  cells: [number, number, number][];
  tips: Map<string, string>;
  max: number;
}

/** Bản đồ nhiệt một màu, nhạt sang đậm theo doanh thu; chỉ ghi số ở các ô lớn (từ 35% ô lớn nhất) để không chồng chữ. */
export function heatmap({ rows, cols, cells, tips, max }: HeatmapOptions): ChartOption {
  const truncateLabel = (text: string) => truncate(text, 14);
  const truncateRow = (text: string) => truncate(text, 24);
  return {
    ...baseOption({ left: 8, right: 16, top: 8, bottom: 56 }),
    tooltip: { ...(tooltipBox('item') as object), formatter: (p: unknown) => tips.get(`${(p as { value: number[] }).value[0]}:${(p as { value: number[] }).value[1]}`) ?? '' } as ChartOption['tooltip'],
    xAxis: { type: 'category', data: cols.map(truncateLabel), position: 'top', axisLabel: { color: INK.secondary, fontSize: 12, interval: 0, rotate: 30 }, axisLine: { show: false }, axisTick: { show: false }, splitArea: { show: false } },
    yAxis: { type: 'category', data: rows.map(truncateRow), inverse: true, axisLabel: { color: INK.primary, fontSize: 12, interval: 0 }, axisLine: { show: false }, axisTick: { show: false } },
    visualMap: { min: 0, max: Math.max(max, 1), orient: 'horizontal', left: 'center', bottom: 4, itemWidth: 14, itemHeight: 160, calculable: false, text: ['Doanh thu cao', 'Thấp'], textStyle: { color: INK.secondary, fontSize: 12 }, inRange: { color: SEQUENTIAL }, formatter: (v: unknown) => compact(Number(v)) } as ChartOption['visualMap'],
    series: [
      {
        type: 'heatmap',
        data: cells,
        itemStyle: { borderColor: INK.surface, borderWidth: 2, borderRadius: 3 },
        label: { show: true, fontSize: 11, rich: { dark: { color: INK.primary, fontSize: 11 }, light: { color: '#ffffff', fontSize: 11 } }, formatter: (p: { value?: unknown }) => { const v = Number((p.value as number[])[2]); if (v < max * 0.35) return ''; return `{${v >= max * 0.65 ? 'light' : 'dark'}|${compact(v)}}`; } },
        emphasis: { itemStyle: { borderColor: INK.primary, borderWidth: 1 } },
      },
    ],
  } as ChartOption;
}

export interface DonutSlice {
  name: string;
  value: number;
  color: string;
}

/** Biểu đồ tròn rỗng giữa (cơ cấu): không ghi chữ trên cung, tên và phần trăm nằm ở danh sách bên cạnh; rê chuột ra đủ số. */
export function donut(slices: DonutSlice[], tips: string[]): ChartOption {
  return {
    animationDuration: 300,
    tooltip: { ...(tooltipBox('item') as object), formatter: (p: unknown) => tips[(p as { dataIndex: number }).dataIndex] ?? '' } as ChartOption['tooltip'],
    series: [
      {
        type: 'pie',
        radius: ['58%', '84%'],
        center: ['50%', '50%'],
        startAngle: 90,
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { borderColor: INK.surface, borderWidth: 2, borderRadius: 4 },
        emphasis: { scaleSize: 4 },
        data: slices.map((s) => ({ name: s.name, value: s.value, itemStyle: { color: s.color } })),
      },
    ],
  } as ChartOption;
}
