import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PurchaseVoucherListParams, StockReceiptInput } from '@foodland/shared';
import { stockVouchersApi } from '../api/stockVouchersApi';

export function useStockVouchers(params: PurchaseVoucherListParams) {
  return useQuery({ queryKey: ['stock-vouchers', params], queryFn: () => stockVouchersApi.list(params), staleTime: 0 });
}

export function useStockReceipt(id: string | null) {
  return useQuery({
    queryKey: ['stock-receipt', id],
    queryFn: () => stockVouchersApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

export function useReturnableIssues(enabled: boolean) {
  return useQuery({
    queryKey: ['stock', 'returnable-issues'],
    queryFn: stockVouchersApi.returnableIssues,
    enabled,
    staleTime: 0,
  });
}

/** Phiếu nhập đổi tồn kho nên phải nạp lại các nơi đang xem tồn. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['stock-vouchers', 'stock-receipt', 'stock', 'items', 'waiting']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveStockReceipt() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: StockReceiptInput }) =>
      id ? stockVouchersApi.update(id, input) : stockVouchersApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteStockReceipt() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => stockVouchersApi.remove(id), onSuccess: invalidate });
}
