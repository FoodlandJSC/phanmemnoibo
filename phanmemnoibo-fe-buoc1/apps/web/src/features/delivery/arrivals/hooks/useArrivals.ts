import { useQuery } from '@tanstack/react-query';
import { arrivalsApi } from '../api/arrivalsApi';

/** Số đã về tính từ chứng từ mua nên mở trang là tải lại. */
export function useArrivals() {
  return useQuery({ queryKey: ['delivery', 'arrivals'], queryFn: arrivalsApi.list, staleTime: 0 });
}
