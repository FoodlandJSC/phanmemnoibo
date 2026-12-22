import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ItemInput } from '@foodland/shared';
import { itemsApi } from '../api/itemsApi';

export function useItems() {
  return useQuery({ queryKey: ['items'], queryFn: itemsApi.list, staleTime: Infinity });
}

/** Ảnh của một vật tư, chỉ tải khi cần xem. Khóa bắt đầu bằng 'items' nên lưu vật tư là tải lại. */
export function useItemImage(id: string | undefined) {
  return useQuery({ queryKey: ['items', 'image', id], queryFn: () => itemsApi.image(id!), enabled: !!id, staleTime: Infinity });
}

export function useSaveItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ItemInput }) =>
      id ? itemsApi.update(id, input) : itemsApi.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['items'] }),
  });
}

export function useDeleteItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => itemsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['items'] }),
  });
}
