import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BankTransferInput } from '@foodland/shared';
import { bankTransfersApi } from '../api/bankTransfersApi';

export function useBankTransfer(id: string | null) {
  return useQuery({
    queryKey: ['bank-transfer', id],
    queryFn: () => bankTransfersApi.get(id as string),
    enabled: id !== null,
    staleTime: 0,
  });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['cash-vouchers', 'cash-balance', 'bank-transfer']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

export function useSaveBankTransfer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: BankTransferInput }) => (id ? bankTransfersApi.update(id, input) : bankTransfersApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useDeleteBankTransfer() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => bankTransfersApi.remove(id), onSuccess: invalidate });
}
