import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ToolDecreaseVoucherInput } from '@foodland/shared';
import { toolDecreasesApi } from '../api/toolDecreasesApi';

export function useToolDecreases() {
  return useQuery({ queryKey: ['tool-decreases'], queryFn: toolDecreasesApi.list, staleTime: 0 });
}

export function useToolDecrease(id: string | null) {
  return useQuery({ queryKey: ['tool-decrease', id], queryFn: () => toolDecreasesApi.get(id as string), enabled: id !== null, staleTime: 0 });
}

export function useDecreaseCandidates(exceptId?: string) {
  return useQuery({ queryKey: ['tool-decrease-candidates', exceptId ?? null], queryFn: () => toolDecreasesApi.candidates(exceptId), staleTime: 0, gcTime: 0 });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  // Ghi giảm đổi số lượng, giá trị còn lại của CCDC và mức phân bổ đề xuất.
  return () => {
    for (const key of ['tool-decreases', 'tool-decrease', 'tool-decrease-candidates', 'tools', 'tool', 'cost-proposal', 'tool-stocktakes']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

export function useSaveToolDecrease() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ToolDecreaseVoucherInput }) => (id ? toolDecreasesApi.update(id, input) : toolDecreasesApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useDeleteToolDecrease() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => toolDecreasesApi.remove(id), onSuccess: invalidate });
}
