import { http } from '@/shared/api/http';

/** Giá đã bán, đã báo gần nhất của khách (bảng `customer_price`). */
export const customerPricesApi = {
  list: (customerId: string): Promise<Record<string, number>> =>
    http.get<Record<string, number>>(`/sales-vouchers/customer-prices/${customerId}`),
};
