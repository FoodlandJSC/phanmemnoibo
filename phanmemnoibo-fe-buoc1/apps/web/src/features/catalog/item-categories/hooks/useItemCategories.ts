import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ItemCategoryInput } from '@foodland/shared';
import { itemCategoriesApi } from '../api/itemCategoriesApi';

export function useItemCategories() {
  return useQuery({ queryKey: ['item-categories'], queryFn: itemCategoriesApi.list, staleTime: Infinity });
}

/** Khóa bắt đầu bằng 'items' để cất/xóa vật tư thì danh sách này cũng nạp lại. */
export function useCategoryMembers() {
  return useQuery({ queryKey: ['items', 'members'], queryFn: itemCategoriesApi.listMembers, staleTime: Infinity });
}

/** Cất hoặc xóa nhóm có thể đổi `categoryCodes` của vật tư nên nạp lại cả hai. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['item-categories'] }),
      queryClient.invalidateQueries({ queryKey: ['items'] }),
    ]);
}

export function useSaveItemCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ItemCategoryInput }) =>
      id ? itemCategoriesApi.update(id, input) : itemCategoriesApi.create(input),
    onSuccess: invalidate,
  });
}

export function useSetItemCategoryActive() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => itemCategoriesApi.setActive(id, isActive),
    onSuccess: invalidate,
  });
}

export function useDeleteItemCategory() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => itemCategoriesApi.remove(id), onSuccess: invalidate });
}
