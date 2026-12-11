import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CashCountInput } from '@foodland/shared';
import { cashCountsApi } from '../api/cashCountsApi';

export function useCashCounts() {
  return useQuery({ queryKey: ['cash-counts'], queryFn: cashCountsApi.list, staleTime: 0 });
}

export function useCashCount(id: string | null) {
  return useQuery({
    queryKey: ['cash-count', id],
    queryFn: () => cashCountsApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

/** Số dư theo sổ kế toán tiền mặt đến hết ngày kiểm kê đến. */
export function useCashBookBalance(toDate: string, enabled: boolean) {
  return useQuery({
    queryKey: ['cash-balance', 'cash', toDate],
    queryFn: () => cashCountsApi.bookBalance(toDate),
    enabled,
    staleTime: 0,
  });
}

export function useReconcile(toDate: string) {
  return useQuery({ queryKey: ['cash-reconcile', toDate], queryFn: () => cashCountsApi.reconcile(toDate), staleTime: 0 });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['cash-counts', 'cash-count']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

export function useSaveCashCount() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CashCountInput }) =>
      id ? cashCountsApi.update(id, input) : cashCountsApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteCashCount() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => cashCountsApi.remove(id), onSuccess: invalidate });
}

export function useLinkAdjustment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, voucherId }: { id: string; voucherId: string }) => cashCountsApi.linkAdjustment(id, voucherId),
    onSuccess: invalidate,
  });
}
