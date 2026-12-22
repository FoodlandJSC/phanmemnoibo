import type { Warehouse } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const warehousesApi = {
  list: () => http.get<Warehouse[]>('/warehouses'),
  create: (input: Omit<Warehouse, 'id'>) => http.post<Warehouse>('/warehouses', input),
  update: (id: string, input: Omit<Warehouse, 'id'>) => http.put<Warehouse>(`/warehouses/${id}`, input),
  setActive: (id: string, isActive: boolean) => http.put(`/warehouses/${id}/active`, { isActive }),
  remove: (id: string) => http.delete(`/warehouses/${id}`),
};
