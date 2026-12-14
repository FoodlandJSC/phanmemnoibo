import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DepartmentInput } from '@foodland/shared';
import { departmentsApi } from '../api/departmentsApi';

export function useDepartments() {
  return useQuery({ queryKey: ['departments'], queryFn: departmentsApi.list, staleTime: Infinity });
}

/** Đổi mã đơn vị kéo theo nhân viên nên nạp lại cả hai. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['departments'] }),
      queryClient.invalidateQueries({ queryKey: ['account-objects'] }),
    ]);
}

export function useSaveDepartment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: DepartmentInput }) =>
      id ? departmentsApi.update(id, input) : departmentsApi.create(input),
    onSuccess: invalidate,
  });
}

export function useSetDepartmentActive() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => departmentsApi.setActive(id, isActive),
    onSuccess: invalidate,
  });
}

export function useDeleteDepartment() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => departmentsApi.remove(id), onSuccess: invalidate });
}
