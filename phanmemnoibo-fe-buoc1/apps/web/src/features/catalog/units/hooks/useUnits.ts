import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UnitInput } from '@foodland/shared';
import { unitsApi } from '../api/unitsApi';

export function useUnits() {
  return useQuery({ queryKey: ['units'], queryFn: unitsApi.list, staleTime: Infinity });
}

export function useSaveUnit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: UnitInput }) =>
      id ? unitsApi.update(id, input) : unitsApi.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['units'] }),
  });
}

export function useDeleteUnit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unitsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['units'] }),
  });
}
