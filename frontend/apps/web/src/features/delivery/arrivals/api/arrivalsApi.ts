import type { Arrival } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const arrivalsApi = {
  list: () => http.get<Arrival[]>('/delivery/arrivals'),
};
