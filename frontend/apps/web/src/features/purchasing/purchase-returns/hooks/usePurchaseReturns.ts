import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PurchaseReturnInput, PurchaseVoucherListParams } from '@foodland/shared';
import { purchaseReturnsApi } from '../api/purchaseReturnsApi';

export function usePurchaseReturns(params: PurchaseVoucherListParams) {
  return useQuery({ queryKey: ['purchase-returns', params], queryFn: () => purchaseReturnsApi.list(params), staleTime: 0 });
}

export function usePurchaseReturn(id: string | null) {
  return useQuery({
    queryKey: ['purchase-return', id],
    queryFn: () => purchaseReturnsApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

export function useReturnSources(isStockOut: boolean, exceptId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['purchase-return-sources', isStockOut, exceptId],
    queryFn: () => purchaseReturnsApi.sources(isStockOut, exceptId),
    enabled,
    staleTime: 0,
  });
}

/** Trả hàng đổi tồn kho nên phải nạp lại các nơi đó. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['purchase-returns', 'purchase-return', 'purchase-return-sources', 'stock', 'stock-vouchers', 'items', 'waiting']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSavePurchaseReturn() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PurchaseReturnInput }) =>
      id ? purchaseReturnsApi.update(id, input) : purchaseReturnsApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeletePurchaseReturn() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => purchaseReturnsApi.remove(id), onSuccess: invalidate });
}
