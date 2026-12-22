import { useEffect, useRef } from 'react';
import { echarts, type ChartOption, type ECharts } from './echarts';

interface EChartProps {
  option: ChartOption;
  height?: number;
  /** Đang nạp lại: giữ nguyên hình cũ, chỉ mờ đi, không nhấp nháy. */
  dim?: boolean;
  /** Bấm vào một phần tử (cột, ô): nhận chỉ số dữ liệu và tên chuỗi. */
  onSelect?: (target: { dataIndex: number; seriesIndex: number; name: string }) => void;
  ariaLabel: string;
}

/** Một biểu đồ ECharts tự co theo khung chứa; dựng một lần, đổi `option` thì cập nhật tại chỗ. */
export function EChart({ option, height = 280, dim, onSelect, ariaLabel }: EChartProps) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const instance = echarts.init(element, undefined, { renderer: 'canvas' });
    chart.current = instance;
    instance.on('click', (params) => {
      if (!selectRef.current) return;
      // Bấm vào tên ở trục (cột bé quá khó bấm trúng): tìm lại vị trí của tên đó.
      if (params.componentType === 'yAxis' || params.componentType === 'xAxis') {
        const axes = instance.getOption()[params.componentType] as { data?: unknown[] }[] | undefined;
        const index = axes?.[0]?.data?.findIndex((d) => (typeof d === 'object' && d !== null ? (d as { value?: unknown }).value : d) === params.value) ?? -1;
        if (index >= 0) selectRef.current({ dataIndex: index, seriesIndex: 0, name: String(params.value ?? '') });
        return;
      }
      if (params.dataIndex === undefined) return;
      selectRef.current({ dataIndex: params.dataIndex, seriesIndex: params.seriesIndex ?? 0, name: String(params.name ?? '') });
    });
    // Bấm vào chỗ trống của dải (cột thấp, hoặc ngay cạnh cột): chọn mục ở vị trí đó, như khi rê chuột thấy hộp số liệu của mục ấy.
    instance.getZr().on('click', (event: { target?: unknown; offsetX: number; offsetY: number }) => {
      if (event.target || !selectRef.current) return;
      try {
        const point: [number, number] = [event.offsetX, event.offsetY];
        if (!instance.containPixel('grid', point)) return;
        const opt = instance.getOption() as { xAxis?: { type?: string; data?: unknown[] }[]; yAxis?: { type?: string; data?: unknown[] }[] };
        const horizontal = opt.yAxis?.[0]?.type === 'category';
        const axis = horizontal ? opt.yAxis?.[0] : opt.xAxis?.[0];
        if (axis?.type !== 'category' || !axis.data?.length) return;
        const converted = instance.convertFromPixel(horizontal ? { yAxisIndex: 0 } : { xAxisIndex: 0 }, horizontal ? event.offsetY : event.offsetX);
        const index = Math.round(Number(converted));
        if (!Number.isFinite(index) || index < 0 || index >= axis.data.length) return;
        const item = axis.data[index];
        selectRef.current({ dataIndex: index, seriesIndex: 0, name: String(typeof item === 'object' && item !== null ? ((item as { value?: unknown }).value ?? '') : (item ?? '')) });
      } catch {
        /* biểu đồ không có lưới: bỏ qua */
      }
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option, true);
  }, [option]);

  return <div ref={host} role="img" aria-label={ariaLabel} className={dim ? 'fa-chart fa-chart-dim' : 'fa-chart'} style={{ height }} />;
}
