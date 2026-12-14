import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountInput } from '@foodland/shared';
import { accountsApi } from '../api/accountsApi';

export function useAccounts() {
  return useQuery({ queryKey: ['accounts'], queryFn: accountsApi.list, staleTime: Infinity });
}

/** Đổi số tài khoản kéo theo kết chuyển, định khoản tự động, tài khoản ngầm định nên nạp lại cả bốn. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(['accounts', 'closing-accounts', 'auto-postings', 'default-accounts', 'fixed-asset-types'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

export function useSaveAccount() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AccountInput }) => (id ? accountsApi.update(id, input) : accountsApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useSetAccountActive() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => accountsApi.setActive(id, isActive),
    onSuccess: invalidate,
  });
}

export function useDeleteAccount() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => accountsApi.remove(id), onSuccess: invalidate });
}
