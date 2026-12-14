import { theme as antdTheme, type ThemeConfig } from '@/shared/ui';

/**
 * Theme Ant Design: xanh lá dịu, chế độ gọn (compact) để mật độ gần MISA.
 * Chỉnh màu/cỡ chữ/bo góc ở đây; màu lưới AG Grid chỉnh trong styles/global.css (biến --ag-*).
 */
export const appTheme: ThemeConfig = {
  algorithm: [antdTheme.compactAlgorithm],
  token: {
    colorPrimary: '#2f855a',
    colorBgLayout: '#f2f7f4',
    borderRadius: 4,
    fontSize: 13,
    fontFamily:
      'Inter, "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  components: {
    Tabs: { horizontalMargin: '0 0 0 0' },
  },
};
