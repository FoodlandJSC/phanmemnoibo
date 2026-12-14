import type { DeliveryConfirmInput, Shipment } from '@foodland/shared';
import { deliveryDb } from '@/mocks/deliveryDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const shipmentsApi = {
  list: (): Promise<Shipment[]> => deliveryDb.shipments(),
  confirm: (input: DeliveryConfirmInput): Promise<void> => deliveryDb.confirm(input),
  revert: (id: string): Promise<void> => deliveryDb.revert(id),
};
