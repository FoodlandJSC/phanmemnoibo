import type { DeliveryConfirmInput, Shipment } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const shipmentsApi = {
  list: () => http.get<Shipment[]>('/delivery/shipments'),
  confirm: (input: DeliveryConfirmInput) => http.post('/delivery/confirm', input),
  revert: (id: string) => http.post(`/delivery/${id}/revert`),
};
