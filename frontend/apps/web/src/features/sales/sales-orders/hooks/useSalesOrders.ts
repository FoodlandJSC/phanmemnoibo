import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SalesOrderInput, SalesOrderListParams } from '@foodland/shared';
import { salesOrdersApi } from '../api/salesOrdersApi';

export function useSalesOrders(params: SalesOrderListParams) {
  return useQuery({ queryKey: ['sales-orders', params], queryFn: () => salesOrdersApi.list(params), staleTime: 0 });
}

export function useSalesOrder(id: string | null) {
  return useQuery({
    queryKey: ['sales-order', id],
    queryFn: () => salesOrdersApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

export function useSalesOrderHistory(id: string | null) {
  return useQuery({ queryKey: ['sales-order-history', id], queryFn: () => salesOrdersApi.history(id as string), enabled: id !== null, staleTime: 0 });
}

export function useOpenOrderLines(enabled = true) {
  return useQuery({ queryKey: ['sales-order-open-lines'], queryFn: salesOrdersApi.openLines, enabled, staleTime: 0 });
}

export function useQuoteLines(enabled = true) {
  return useQuery({ queryKey: ['quote-lines'], queryFn: salesOrdersApi.quoteLines, enabled, staleTime: 0 });
}

/** Đơn đặt hàng đổi số "Khách đặt" ở Tồn kho. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['sales-orders', 'sales-order', 'sales-order-history', 'sales-order-open-lines', 'stock', 'reference-docs']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveSalesOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SalesOrderInput }) =>
      id ? salesOrdersApi.update(id, input) : salesOrdersApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteSalesOrder() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => salesOrdersApi.remove(id), onSuccess: invalidate });
}
