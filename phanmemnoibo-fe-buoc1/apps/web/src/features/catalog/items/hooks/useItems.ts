import { useQuery } from '@tanstack/react-query';
import { itemsApi } from '../api/itemsApi';

export function useItems() {
  return useQuery({ queryKey: ['items'], queryFn: itemsApi.list, staleTime: Infinity });
}
