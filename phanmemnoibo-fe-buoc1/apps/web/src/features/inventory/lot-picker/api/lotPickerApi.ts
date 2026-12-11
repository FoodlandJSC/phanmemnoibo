import { salesVouchersDb } from '@/mocks/salesVouchersDb';

/** Khi có backend chỉ thay thân hàm (đọc `v_stock_layer`). */
export const lotPickerApi = {
  availableLots: (itemId: string, exceptVoucherId?: string) => salesVouchersDb.availableLots(itemId, exceptVoucherId),
};
