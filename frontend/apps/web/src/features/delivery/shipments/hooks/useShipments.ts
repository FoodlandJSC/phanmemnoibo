import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ID } from '@foodland/shared';
import { shipmentsApi } from '../api/shipmentsApi';

/** Trạng thái đổi theo chứng từ bán và người khác xác nhận nên mở trang là tải lại. */
export function useShipments(refreshMs?: number) {
  return useQuery({
    queryKey: ['delivery', 'shipments'],
    queryFn: shipmentsApi.list,
    staleTime: 0,
    ...(refreshMs ? { refetchInterval: refreshMs } : {}),
  });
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

/** Tọa độ của các đơn đang hiện trên bản đồ. Địa chỉ mới được tra nền nên tự hỏi lại mỗi vài giây tới khi tra xong. */
export function useShipmentGeo(items: { id: ID; address: string }[]) {
  const key = items.map((i) => i.id).join(',');
  return useQuery({
    queryKey: ['delivery', 'geo', key],
    queryFn: () => shipmentsApi.geo({ items }),
    enabled: items.length > 0,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.pending ? 6_000 : false),
  });
}

/** Vị trí người giao đang chia sẻ; nạp lại mỗi 15 giây. */
export function useDrivers() {
  return useQuery({
    queryKey: ['delivery', 'drivers'],
    queryFn: shipmentsApi.drivers,
    staleTime: 0,
    refetchInterval: 15_000,
  });
}

export function useSendLocation() {
  return useMutation({ mutationFn: shipmentsApi.sendLocation });
}
