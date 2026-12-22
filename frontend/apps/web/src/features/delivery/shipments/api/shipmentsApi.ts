import type {
  DeliveryConfirmInput,
  DriverLocation,
  DriverLocationInput,
  Shipment,
  ShipmentGeoRequest,
  ShipmentGeoResponse,
} from '@foodland/shared';
import { http } from '@/shared/api/http';

export const shipmentsApi = {
  list: () => http.get<Shipment[]>('/delivery/shipments'),
  confirm: (input: DeliveryConfirmInput) => http.post('/delivery/confirm', input),
  revert: (id: string) => http.post(`/delivery/${id}/revert`),
  geo: (input: ShipmentGeoRequest) => http.post<ShipmentGeoResponse>('/delivery/geo', input),
  drivers: () => http.get<DriverLocation[]>('/delivery/drivers'),
  sendLocation: (input: DriverLocationInput) => http.post('/delivery/location', input),
};
