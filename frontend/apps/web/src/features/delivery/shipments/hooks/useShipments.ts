import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { shipmentsApi } from '../api/shipmentsApi';

/** Trạng thái đổi theo chứng từ bán và người khác xác nhận nên mở trang là tải lại. */
export function useShipments() {
  return useQuery({ queryKey: ['delivery', 'shipments'], queryFn: shipmentsApi.list, staleTime: 0 });
}

export function useConfirmDelivery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: shipmentsApi.confirm,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['delivery'] }),
  });
}

export function useRevertDelivery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: shipmentsApi.revert,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['delivery'] }),
  });
}
