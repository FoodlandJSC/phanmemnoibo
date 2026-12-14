import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SalesVoucherInput, SalesVoucherListParams } from '@foodland/shared';
import { salesVouchersApi } from '../api/salesVouchersApi';

export function useSalesVouchers(params: SalesVoucherListParams) {
  return useQuery({ queryKey: ['sales-vouchers', params], queryFn: () => salesVouchersApi.list(params) });
}

export function useSalesVoucher(id: string | null) {
  return useQuery({
    queryKey: ['sales-voucher', id],
    queryFn: () => salesVouchersApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

/** Chứng từ bán đổi tồn kho, danh sách nhập/xuất kho và giá bán đã báo cho khách. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['sales-vouchers', 'sales-voucher', 'stock', 'stock-vouchers', 'items', 'customer-prices', 'waiting']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveSalesVoucher() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SalesVoucherInput }) =>
      id ? salesVouchersApi.update(id, input) : salesVouchersApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteSalesVoucher() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => salesVouchersApi.remove(id), onSuccess: invalidate });
}
