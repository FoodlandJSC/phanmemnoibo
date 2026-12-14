import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CompanyBankAccountInput } from '@foodland/shared';
import { bankAccountsApi } from '../api/bankAccountsApi';

export function useBankAccounts() {
  return useQuery({ queryKey: ['bank-accounts'], queryFn: bankAccountsApi.list, staleTime: Infinity });
}

/** Số tài khoản hiện ở danh sách tiền gửi nên nạp lại cả danh sách đó. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => Promise.all(['bank-accounts', 'cash-vouchers'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

export function useBankBalance(accountId: string) {
  return useQuery({ queryKey: ['bank-lookup', 'balance', accountId], queryFn: () => bankAccountsApi.lookupBalance(accountId), staleTime: 0, gcTime: 0 });
}

export function useBankHistory(accountId: string, range: { from: string; to: string } | null) {
  return useQuery({
    queryKey: ['bank-lookup', 'history', accountId, range],
    queryFn: () => bankAccountsApi.lookupHistory(accountId, range!.from, range!.to),
    enabled: range !== null,
    staleTime: 0,
    gcTime: 0,
  });
}

export function useSaveBankAccount() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CompanyBankAccountInput }) => (id ? bankAccountsApi.update(id, input) : bankAccountsApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useSetBankAccountActive() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => bankAccountsApi.setActive(id, isActive), onSuccess: invalidate });
}

export function useDeleteBankAccount() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => bankAccountsApi.remove(id), onSuccess: invalidate });
}
