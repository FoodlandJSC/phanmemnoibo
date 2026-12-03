import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ItemInput } from '@foodland/shared';
import { itemsApi } from '../api/itemsApi';

export function useItems() {
  return useQuery({ queryKey: ['items'], queryFn: itemsApi.list, staleTime: Infinity });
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
