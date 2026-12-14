import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PurchaseOrderInput, PurchaseOrderListParams } from '@foodland/shared';
import { purchaseOrdersApi } from '../api/purchaseOrdersApi';

export function usePurchaseOrders(params: PurchaseOrderListParams) {
  return useQuery({
    queryKey: ['purchase-orders', params],
    queryFn: () => purchaseOrdersApi.list(params),
  });
}

export function usePurchaseOrder(id: string | null) {
  return useQuery({
    queryKey: ['purchase-order', id],
    queryFn: () => purchaseOrdersApi.get(id as string),
    enabled: id !== null,
  });
}

export function useSavePurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PurchaseOrderInput }) =>
      id ? purchaseOrdersApi.update(id, input) : purchaseOrdersApi.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['purchase-order'] });
    },
  });
}

export function useDeletePurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => purchaseOrdersApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
    },
  });
}
