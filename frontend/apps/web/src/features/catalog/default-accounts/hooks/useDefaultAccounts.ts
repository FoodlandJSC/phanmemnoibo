import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DefaultAccountInput } from '@foodland/shared';
import { defaultAccountsApi } from '../api/defaultAccountsApi';

export function useDefaultAccounts() {
  return useQuery({ queryKey: ['default-accounts'], queryFn: defaultAccountsApi.list, staleTime: Infinity });
}

export function useSaveDefaultAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: DefaultAccountInput }) => (id ? defaultAccountsApi.update(id, input) : defaultAccountsApi.create(input)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['default-accounts'] }),
  });
}

export function useDeleteDefaultAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => defaultAccountsApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['default-accounts'] }),
  });
}
