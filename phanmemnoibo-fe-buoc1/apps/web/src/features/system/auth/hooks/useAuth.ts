import type { LoginInput } from '@foodland/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/authApi';

export const SESSION_KEY = 'session';

export const useSession = () => useQuery({ queryKey: [SESSION_KEY], queryFn: () => authApi.session(), staleTime: Infinity });

/** Đổi phiên thì bỏ hết dữ liệu đã tải của người trước, rồi đọc phiên mới. */
function useSwitchSession() {
  const queryClient = useQueryClient();
  return async () => {
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY });
    await queryClient.invalidateQueries({ queryKey: [SESSION_KEY] });
  };
}

// `always`: đăng nhập, đăng xuất không phụ thuộc quyền của trang đang đứng.
export function useLogin() {
  const switchSession = useSwitchSession();
  return useMutation({ mutationFn: (input: LoginInput) => authApi.login(input), onSuccess: switchSession, meta: { always: true } });
}

export function useLogout() {
  const switchSession = useSwitchSession();
  return useMutation({ mutationFn: () => authApi.logout(), onSuccess: switchSession, meta: { always: true } });
}
