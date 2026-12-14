import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CostAllocationVoucherInput } from '@foodland/shared';
import { costAllocationsApi } from '../api/costAllocationsApi';

export function useCostAllocations() {
  return useQuery({ queryKey: ['cost-allocations'], queryFn: costAllocationsApi.list, staleTime: 0 });
}

export function useCostAllocation(id: string | null) {
  return useQuery({ queryKey: ['cost-allocation', id], queryFn: () => costAllocationsApi.get(id as string), enabled: id !== null, staleTime: 0 });
}

export function useCostProposal(month: number, year: number, enabled: boolean) {
  return useQuery({ queryKey: ['cost-proposal', month, year], queryFn: () => costAllocationsApi.propose(month, year), enabled, staleTime: 0, gcTime: 0 });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['cost-allocations', 'cost-allocation']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

export function useSaveCostAllocation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CostAllocationVoucherInput }) => (id ? costAllocationsApi.update(id, input) : costAllocationsApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useDeleteCostAllocation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => costAllocationsApi.remove(id), onSuccess: invalidate });
}
