import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PurchaseCostVoucherParams, PurchaseVoucherInput, PurchaseVoucherListParams } from '@foodland/shared';
import { purchaseVouchersApi } from '../api/purchaseVouchersApi';

export function usePurchaseVouchers(params: PurchaseVoucherListParams) {
  return useQuery({ queryKey: ['purchase-vouchers', params], queryFn: () => purchaseVouchersApi.list(params) });
}

export function usePurchaseVoucher(id: string | null) {
  return useQuery({
    queryKey: ['purchase-voucher', id],
    queryFn: () => purchaseVouchersApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

export function useOpenOrderLines(supplierId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['purchase-order', 'open-lines', supplierId ?? ''],
    queryFn: () => purchaseVouchersApi.openOrderLines(supplierId),
    enabled,
    staleTime: 0,
  });
}

/** Chứng từ chi phí mua hàng, cho hộp chọn và tab Chi phí. */
export function useCostVouchers(params: PurchaseCostVoucherParams, enabled = true) {
  return useQuery({
    queryKey: ['purchase-cost-vouchers', params],
    queryFn: () => purchaseVouchersApi.costVouchers(params),
    enabled,
    staleTime: 0,
  });
}

/** Chứng từ mua đổi tồn kho và số nhận của đơn mua nên phải nạp lại các nơi đó. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['purchase-vouchers', 'purchase-voucher', 'purchase-orders', 'purchase-order', 'purchase-cost-vouchers', 'stock', 'stock-vouchers', 'items', 'waiting']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSavePurchaseVoucher() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PurchaseVoucherInput }) =>
      id ? purchaseVouchersApi.update(id, input) : purchaseVouchersApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeletePurchaseVoucher() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => purchaseVouchersApi.remove(id), onSuccess: invalidate });
}
