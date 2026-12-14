import { salesVouchersDb } from '@/mocks/salesVouchersDb';

/** Giá đã bán, đã báo gần nhất của khách; khi có backend đọc bảng `customer_price`. */
export const customerPricesApi = {
  list: (customerId: string): Promise<Record<string, number>> => salesVouchersDb.customerPrices(customerId),
};
