import type { Role } from '@foodland/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SESSION_KEY } from '@/features/system/auth';
import { rolesApi } from '../api/rolesApi';

export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => rolesApi.list() });

/** Đổi quyền thì nạp lại cả phiên, để người đang đăng nhập thấy ngay. */
function useRoleMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([['roles'], [SESSION_KEY], ['profile']].map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}

export const useCreateRole = () => useRoleMutation((role: Omit<Role, 'code'>) => rolesApi.create(role));
export const useUpdateRole = () => useRoleMutation(({ code, ...role }: Role) => rolesApi.update(code, role));
export const useRemoveRole = () => useRoleMutation((code: string) => rolesApi.remove(code));
