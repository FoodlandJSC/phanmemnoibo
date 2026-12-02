import { useQuery } from '@tanstack/react-query';
import { suppliersApi } from '../api/suppliersApi';

export function useSuppliers() {
  return useQuery({ queryKey: ['suppliers'], queryFn: suppliersApi.list, staleTime: Infinity });
}
