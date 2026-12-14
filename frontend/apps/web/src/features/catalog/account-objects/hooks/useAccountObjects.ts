import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountObject, AccountObjectInput, PartnerRole } from '@foodland/shared';
import { accountObjectsApi } from '../api/accountObjectsApi';
import { ROLE_CONFIG } from '../config/roles';

/** Danh sách đối tượng theo vai trò. */
export function useAccountObjects(role: PartnerRole) {
  const select = useCallback(
    (all: AccountObject[]) => all.filter((o) => o[ROLE_CONFIG[role].flag]),
    [role],
  );
  return useQuery({ queryKey: ['account-objects'], queryFn: accountObjectsApi.list, staleTime: Infinity, select });
}

export function useSaveAccountObject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AccountObjectInput }) =>
      id ? accountObjectsApi.update(id, input) : accountObjectsApi.create(input),
    // Trả về promise để nơi gọi chỉ chạy tiếp khi danh sách đã nạp lại.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account-objects'] }),
  });
}

export function useDeleteAccountObject(role: PartnerRole) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => accountObjectsApi.remove(id, role),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account-objects'] }),
  });
}
