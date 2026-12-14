import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ISODate, ToolStocktakeInput } from '@foodland/shared';
import { toolStocktakesApi } from '../api/toolStocktakesApi';

export function useToolStocktakes() {
  return useQuery({ queryKey: ['tool-stocktakes'], queryFn: toolStocktakesApi.list, staleTime: 0 });
}

export function useToolStocktake(id: string | null) {
  return useQuery({ queryKey: ['tool-stocktake', id], queryFn: () => toolStocktakesApi.get(id as string), enabled: id !== null, staleTime: 0 });
}

export function useStocktakeProposal(countDate: ISODate, enabled: boolean) {
  return useQuery({ queryKey: ['tool-stocktake-proposal', countDate], queryFn: () => toolStocktakesApi.propose(countDate), enabled, staleTime: 0, gcTime: 0 });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['tool-stocktakes', 'tool-stocktake']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

export function useSaveToolStocktake() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ToolStocktakeInput }) => (id ? toolStocktakesApi.update(id, input) : toolStocktakesApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useDeleteToolStocktake() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => toolStocktakesApi.remove(id), onSuccess: invalidate });
}
