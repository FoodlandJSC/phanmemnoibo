import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { stockApi } from '../api/stockApi';

const ALL_DATES = { from: '0000-01-01', to: '9999-12-31' };

/** Tồn kho đổi theo chứng từ ở nơi khác nên mở trang là tải lại (không giữ cache lâu). */
export function useStockOverview(warehouseCodes: string[], priceRange: { from: string; to: string } = ALL_DATES) {
  return useQuery({
    queryKey: ['stock', 'overview', warehouseCodes, priceRange.from, priceRange.to],
    queryFn: () => stockApi.overview(warehouseCodes, priceRange.from, priceRange.to),
    staleTime: 0,
  });
}

export function useStockDetail(itemId: string | null, warehouseCodes: string[]) {
  return useQuery({
    queryKey: ['stock', 'detail', itemId, warehouseCodes],
    queryFn: () => stockApi.detail(itemId!, warehouseCodes),
    enabled: itemId !== null,
    staleTime: 0,
  });
}

/** Dòng tồn đầu kỳ đang nhập nên không tự tải lại. */
export function useOpeningStock() {
  return useQuery({ queryKey: ['opening-entries', 'stock'], queryFn: stockApi.openingLines, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });
}

/** Tồn đầu kỳ ảnh hưởng tồn kho, danh mục vật tư, bảng chọn lô nên nạp lại hết. */
export function useSaveOpeningStock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: stockApi.saveOpening,
    onSuccess: () => queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'opening-entries' }),
  });
}
