import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { StockCountInput } from '@foodland/shared';
import { stockCountsApi } from '../api/stockCountsApi';

export function useStockCounts() {
  return useQuery({ queryKey: ['stock-counts'], queryFn: stockCountsApi.list, staleTime: Infinity });
}

export function useBalances(toDate: string, warehouseCodes: string[]) {
  return useQuery({
    queryKey: ['stock', 'balances', toDate, warehouseCodes],
    queryFn: () => stockCountsApi.balances(toDate, warehouseCodes),
    enabled: warehouseCodes.length > 0,
    staleTime: 0,
  });
}

export function useSaveStockCount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: StockCountInput }) =>
      id ? stockCountsApi.update(id, input) : stockCountsApi.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['stock-counts'] }),
  });
}

export function useDeleteStockCount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => stockCountsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['stock-counts'] }),
  });
}
