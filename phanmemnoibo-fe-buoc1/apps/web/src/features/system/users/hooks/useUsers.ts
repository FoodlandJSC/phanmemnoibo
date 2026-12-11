import type { AppUserInput } from '@foodland/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SESSION_KEY } from '@/features/system/auth';
import { usersApi } from '../api/usersApi';

export const useUsers = () => useQuery({ queryKey: ['users'], queryFn: () => usersApi.list() });

export function useSaveUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AppUserInput }) => (id ? usersApi.update(id, input) : usersApi.create(input)),
    onSuccess: () =>
      Promise.all([['users'], [SESSION_KEY], ['profile']].map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}
