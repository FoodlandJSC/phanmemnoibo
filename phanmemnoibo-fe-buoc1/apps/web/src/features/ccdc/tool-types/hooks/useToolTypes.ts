import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ToolTypeInput } from '@foodland/shared';
import { toolTypesApi } from '../api/toolTypesApi';

export function useToolTypes() {
  return useQuery({ queryKey: ['tool-types'], queryFn: toolTypesApi.list, staleTime: Infinity });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['tool-types'] });
}

export function useSaveToolType() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ToolTypeInput }) => (id ? toolTypesApi.update(id, input) : toolTypesApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useSetToolTypeActive() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => toolTypesApi.setActive(id, isActive),
    onSuccess: invalidate,
  });
}

export function useDeleteToolType() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => toolTypesApi.remove(id), onSuccess: invalidate });
}
