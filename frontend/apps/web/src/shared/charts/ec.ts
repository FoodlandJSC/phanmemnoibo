/**
 * Biểu đồ ECharts. Tách khỏi `index.ts` để trang nào không dùng thì không kéo thư viện vào gói của mình:
 * chỉ import tệp này ở trang nạp theo yêu cầu (React.lazy).
 */
export { EChart } from './EChart';
export { ChartCard, type LegendItem, type TableView } from './ChartCard';
export { StatTile } from './StatTile';
export { baseOption, categoryAxis, compact, full, tipHtml, tooltipBox, valueAxis, COMPARE, DOWN, INK, SEQUENTIAL, SERIES, UP, type TipRow } from './theme';
export type { ChartOption } from './echarts';

