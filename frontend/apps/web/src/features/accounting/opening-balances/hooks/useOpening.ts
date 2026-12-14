import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountObjectKind } from '@foodland/shared';
import { openingApi } from '../api/openingApi';

export function useOpeningOverview() {
  return useQuery({ queryKey: ['opening', 'overview'], queryFn: openingApi.overview, staleTime: 0 });
}

export function useOpeningCheck() {
  return useQuery({ queryKey: ['opening', 'check'], queryFn: openingApi.check, staleTime: 0 });
}

/** Dòng của hộp nhập: người dùng đang gõ nên không tự tải lại. */
const entryOptions = { staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

export function useBankEntries(defaultAccountNo: string) {
  return useQuery({ queryKey: ['opening-entries', 'bank', defaultAccountNo], queryFn: () => openingApi.bankEntries(defaultAccountNo), ...entryOptions });
}

export function usePartnerEntries(kind: AccountObjectKind, accountNo: string) {
  return useQuery({
    queryKey: ['opening-entries', kind, accountNo],
    queryFn: () => openingApi.partnerEntries(kind, accountNo),
    enabled: accountNo !== '',
    ...entryOptions,
  });
}

/** Số dư đầu kỳ ảnh hưởng tồn quỹ, công nợ, hộp thu trả tiền nên nạp lại hết (trừ dòng đang nhập). */
export function useOpeningMutation<T, R = void>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'opening-entries' }),
  });
}
