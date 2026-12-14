import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClosingAccountInput } from '@foodland/shared';
import { closingAccountsApi } from '../api/closingAccountsApi';

export function useClosingAccounts() {
  return useQuery({ queryKey: ['closing-accounts'], queryFn: closingAccountsApi.list, staleTime: Infinity });
}

export function useSaveClosingAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ClosingAccountInput }) => (id ? closingAccountsApi.update(id, input) : closingAccountsApi.create(input)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['closing-accounts'] }),
  });
}

export function useSetClosingAccountActive() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => closingAccountsApi.setActive(id, isActive),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['closing-accounts'] }),
  });
}

export function useDeleteClosingAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => closingAccountsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['closing-accounts'] }),
  });
}
