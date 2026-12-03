import { useQuery } from '@tanstack/react-query';
import { warehousesApi } from '../api/warehousesApi';

export function useWarehouses() {
  return useQuery({ queryKey: ['warehouses'], queryFn: warehousesApi.list, staleTime: Infinity });
}
