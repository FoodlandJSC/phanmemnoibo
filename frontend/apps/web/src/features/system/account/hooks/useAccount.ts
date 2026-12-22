import type { LoginField, LogQuery, PasswordChangeInput, ProfileInput } from '@foodland/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountApi } from '../api/accountApi';

export const useProfile = () =>
  useQuery({ queryKey: ['profile'], queryFn: () => accountApi.get(), staleTime: Infinity });
export const useLoginDevices = (query: LogQuery) =>
  useQuery({
    queryKey: ['login-devices', query],
    queryFn: () => accountApi.devices(query),
    placeholderData: keepPreviousData,
  });
export const useActivities = (query: LogQuery) =>
  useQuery({
    queryKey: ['activities', query],
    queryFn: () => accountApi.activities(query),
    placeholderData: keepPreviousData,
  });

export function useLogoutDevices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => accountApi.logoutDevices(ids),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['login-devices'] }),
        queryClient.invalidateQueries({ queryKey: ['activities'] }),
      ]),
  });
}

function useProfileMutation<T>(mutationFn: (input: T) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['profile'] }),
  });
}

export const useSaveProfile = () =>
  useProfileMutation((input: ProfileInput) => accountApi.save(input));
export const useSaveAvatar = () =>
  useProfileMutation((avatar: string) => accountApi.saveAvatar(avatar));
export const useChangeLogin = () =>
  useProfileMutation(({ field, value }: { field: LoginField; value: string }) =>
    accountApi.changeLogin(field, value),
  );
/** Bật, tắt 2 yếu tố làm đổi hồ sơ (cờ đã bật) và thêm dòng vào nhật ký. */
function useTwoFactorMutation<V>(mutationFn: (input: V) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['profile'] }), queryClient.invalidateQueries({ queryKey: ['activities'] })]),
  });
}
export const useRequestTwoFactor = () => useMutation({ mutationFn: (password: string) => accountApi.requestTwoFactor(password) });
export const useResendTwoFactor = () => useMutation({ mutationFn: (challenge: string) => accountApi.resendTwoFactor(challenge) });
export const useEnableTwoFactor = () => useTwoFactorMutation(({ challenge, code }: { challenge: string; code: string }) => accountApi.enableTwoFactor(challenge, code));
export const useDisableTwoFactor = () => useTwoFactorMutation((password: string) => accountApi.disableTwoFactor(password));

export function useChangePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PasswordChangeInput) => accountApi.changePassword(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['activities'] }),
  });
}
