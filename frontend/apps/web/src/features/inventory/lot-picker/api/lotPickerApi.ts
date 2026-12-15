import type { AvailableLot } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

/** Loại chứng từ đang sửa mà mã `exceptVoucherId` trỏ tới. */
export type LotHolderKind = 'sales' | 'purchaseReturn' | 'issue';

/** Lô còn tồn của một mặt hàng (đọc `v_stock_layer`), hạn dùng gần nhất lên đầu. */
export const lotPickerApi = {
  availableLots: (itemId: string, exceptVoucherId?: string, exceptKind?: LotHolderKind): Promise<AvailableLot[]> =>
    http.get<AvailableLot[]>(`/sales-vouchers/available-lots/${itemId}${query({ exceptVoucherId, exceptKind })}`),
};
