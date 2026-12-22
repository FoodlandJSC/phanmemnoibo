import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LotAllocation } from '@foodland/shared';
import { usePermissions } from '@/shared/auth/access';
import { waitingApi } from '../api/waitingApi';

export function useWaiting() {
  return useQuery({
    queryKey: ['waiting'],
    queryFn: waitingApi.list,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

/** Số đơn đang chờ hàng, cho con số cảnh báo trên menu. */
export function useWaitingCount() {
  // Chỉ hỏi khi được xem "Chờ hàng về": tài khoản khác (ví dụ Vận chuyển) gọi sẽ bị từ chối mỗi lần đổi trang.
  const allowed = usePermissions().levelOf('waiting') !== 'none';
  const { data } = useQuery({
    queryKey: ['waiting'],
    queryFn: waitingApi.list,
    staleTime: 0,
    enabled: allowed,
  });
  return new Set(data?.lines.map((l) => l.voucherId)).size;
}

/** Phân bổ đổi chứng từ bán, tồn kho và danh sách chờ. Lỗi cũng nạp lại: số liệu có thể đã đổi. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [
      'waiting',
      'sales-vouchers',
      'sales-voucher',
      'stock',
      'stock-vouchers',
      'items',
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useAllocate() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (allocations: LotAllocation[]) => waitingApi.allocate(allocations),
    onSettled: refresh,
  });
}

export function useAllocatedFrom(receiptNo: string | undefined) {
  return useQuery({
    queryKey: ['waiting', 'allocated', receiptNo],
    queryFn: () => waitingApi.allocatedFrom(receiptNo!),
    enabled: Boolean(receiptNo),
    staleTime: 0,
  });
}

export function useUnallocate() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (receiptNo: string) => waitingApi.unallocate(receiptNo),
    onSettled: refresh,
  });
}
