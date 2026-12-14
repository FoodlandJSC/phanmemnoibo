import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SalesReturn, SalesReturnInput, SalesReturnListParams } from '@foodland/shared';
import { salesReturnsApi } from '../api/salesReturnsApi';

export function useSalesReturns(params: SalesReturnListParams) {
  return useQuery({ queryKey: ['sales-returns', params], queryFn: () => salesReturnsApi.list(params), staleTime: 0 });
}

export function useSalesReturn(id: string | null) {
  return useQuery({
    queryKey: ['sales-return', id],
    queryFn: () => salesReturnsApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

export function useReturnSources(type: SalesReturn['type'], exceptId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['sales-return-sources', type, exceptId],
    queryFn: () => salesReturnsApi.sources(type, exceptId),
    enabled,
    staleTime: 0,
  });
}

export function useSoldIssues(enabled: boolean) {
  return useQuery({ queryKey: ['sold-issues'], queryFn: salesReturnsApi.soldIssues, enabled, staleTime: 0 });
}

/** Hàng bán bị trả lại nhập lại kho nên phải nạp lại các nơi đó. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['sales-returns', 'sales-return', 'sales-return-sources', 'sold-issues', 'stock', 'stock-vouchers', 'items', 'waiting', 'reference-docs']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveSalesReturn() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SalesReturnInput }) =>
      id ? salesReturnsApi.update(id, input) : salesReturnsApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteSalesReturn() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => salesReturnsApi.remove(id), onSuccess: invalidate });
}
