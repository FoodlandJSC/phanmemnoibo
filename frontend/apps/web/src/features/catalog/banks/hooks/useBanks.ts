import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BankInput } from '@foodland/shared';
import { banksApi } from '../api/banksApi';

export function useBanks() {
  return useQuery({ queryKey: ['banks'], queryFn: banksApi.list, staleTime: Infinity });
}

/** Đổi tên ngân hàng kéo theo tên ở tài khoản ngân hàng. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () => Promise.all(['banks', 'bank-accounts'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

export function useSaveBank() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: BankInput }) => (id ? banksApi.update(id, input) : banksApi.create(input)),
    onSuccess: invalidate,
  });
}

export function useSetBankActive() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => banksApi.setActive(id, isActive), onSuccess: invalidate });
}

export function useDeleteBank() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => banksApi.remove(id), onSuccess: invalidate });
}
