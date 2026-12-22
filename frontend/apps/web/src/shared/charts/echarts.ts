/**
 * Apache ECharts, chỉ nạp các phần đang dùng để gói nhỏ. Thêm loại biểu đồ mới thì đăng ký ở đây.
 * Trang dùng biểu đồ nên được nạp theo yêu cầu (React.lazy) để thư viện không nằm trong gói chính.
 */
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart } from 'echarts/charts';
import type { BarSeriesOption, HeatmapSeriesOption, LineSeriesOption, PieSeriesOption } from 'echarts/charts';
import { GridComponent, MarkLineComponent, TooltipComponent, VisualMapComponent } from 'echarts/components';
import type { GridComponentOption, MarkLineComponentOption, TooltipComponentOption, VisualMapComponentOption } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { ComposeOption, ECharts } from 'echarts/core';

echarts.use([BarChart, LineChart, HeatmapChart, PieChart, GridComponent, TooltipComponent, MarkLineComponent, VisualMapComponent, CanvasRenderer]);

export type ChartOption = ComposeOption<
  BarSeriesOption | LineSeriesOption | HeatmapSeriesOption | PieSeriesOption | GridComponentOption | TooltipComponentOption | MarkLineComponentOption | VisualMapComponentOption
>;
export type { ECharts };
export { echarts };
