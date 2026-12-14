import type { Arrival } from '@foodland/shared';
import { deliveryDb } from '@/mocks/deliveryDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const arrivalsApi = {
  list: (): Promise<Arrival[]> => deliveryDb.arrivals(),
};
