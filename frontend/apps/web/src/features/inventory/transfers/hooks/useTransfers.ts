import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PurchaseVoucherListParams, StockTransferInput } from '@foodland/shared';
import { transfersApi } from '../api/transfersApi';

export function useTransfers(params: PurchaseVoucherListParams) {
  return useQuery({ queryKey: ['stock-transfers', params], queryFn: () => transfersApi.list(params), staleTime: 0 });
}

export function useTransfer(id: string | null) {
  return useQuery({
    queryKey: ['stock-transfer', id],
    queryFn: () => transfersApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

/** Chuyển kho đổi tồn từng kho nên phải nạp lại các nơi đang xem tồn. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['stock-transfers', 'stock-transfer', 'stock', 'stock-vouchers', 'items', 'waiting']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveTransfer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: StockTransferInput }) =>
      id ? transfersApi.update(id, input) : transfersApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteTransfer() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => transfersApi.remove(id), onSuccess: invalidate });
}
