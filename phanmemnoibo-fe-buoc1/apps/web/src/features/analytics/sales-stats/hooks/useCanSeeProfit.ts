import { usePermissions } from '@/shared/auth/access';

/**
 * `[GIẢ ĐỊNH]` lợi nhuận chỉ cho người xem được Quỹ hoặc Ngân hàng (ADMIN, kế toán, ban giám đốc);
 * marketing, thị trường không xem. Dùng chung cho Tổng quan và Thống kê bán hàng.
 */
export function useCanSeeProfit() {
  const { levelOf } = usePermissions();
  return levelOf('cash') !== 'none' || levelOf('bank') !== 'none';
}
