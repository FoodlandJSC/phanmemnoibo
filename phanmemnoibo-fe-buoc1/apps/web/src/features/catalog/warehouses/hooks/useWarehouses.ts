import { useQuery } from '@tanstack/react-query';
import type { Warehouse } from '@foodland/shared';
import { createCatalogHooks } from '@/shared/hooks/createCatalogHooks';
import { warehousesApi } from '../api/warehousesApi';

export const warehouseHooks = createCatalogHooks('warehouses', warehousesApi);

const activeOnly = (rows: Warehouse[]) => rows.filter((w) => w.isActive);

/** Kho đang theo dõi, cho các ô chọn trên chứng từ. */
export function useWarehouses() {
  return useQuery({ queryKey: ['warehouses'], queryFn: warehousesApi.list, staleTime: Infinity, select: activeOnly });
}

/** Mọi kho, kể cả đã ngừng theo dõi: để xem tồn và hiện tên kho trên bản ghi cũ. */
export const useAllWarehouses = () => warehouseHooks.useList();
