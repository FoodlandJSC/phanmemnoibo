import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QuotationInput, QuotationListParams } from '@foodland/shared';
import { quotationsApi } from '../api/quotationsApi';

export function useQuotations(params: QuotationListParams) {
  return useQuery({ queryKey: ['quotations', params], queryFn: () => quotationsApi.list(params), staleTime: 0 });
}

export function useQuotation(id: string | null) {
  return useQuery({
    queryKey: ['quotation', id],
    queryFn: () => quotationsApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['quotations', 'quotation', 'reference-docs']) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };
}

export function useSaveQuotation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: QuotationInput }) =>
      id ? quotationsApi.update(id, input) : quotationsApi.create(input),
    onSuccess: invalidate,
  });
}

export function useDeleteQuotation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => quotationsApi.remove(id), onSuccess: invalidate });
}
