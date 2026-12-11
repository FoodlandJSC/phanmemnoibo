import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AutoPostingInput } from '@foodland/shared';
import { autoPostingsApi } from '../api/autoPostingsApi';

export function useAutoPostings() {
  return useQuery({ queryKey: ['auto-postings'], queryFn: autoPostingsApi.list, staleTime: Infinity });
}

export function useSaveAutoPosting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AutoPostingInput }) => (id ? autoPostingsApi.update(id, input) : autoPostingsApi.create(input)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['auto-postings'] }),
  });
}

export function useDeleteAutoPosting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => autoPostingsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['auto-postings'] }),
  });
}
