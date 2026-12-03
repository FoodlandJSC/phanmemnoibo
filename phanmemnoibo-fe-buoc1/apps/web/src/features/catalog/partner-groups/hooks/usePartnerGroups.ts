import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PartnerGroupInput } from '@foodland/shared';
import { partnerGroupsApi } from '../api/partnerGroupsApi';

export function usePartnerGroups() {
  return useQuery({ queryKey: ['partner-groups'], queryFn: partnerGroupsApi.list, staleTime: Infinity });
}

/** Khóa bắt đầu bằng 'account-objects' để cất/xóa đối tượng thì danh sách này cũng nạp lại. */
export function usePartners() {
  return useQuery({ queryKey: ['account-objects', 'partners'], queryFn: partnerGroupsApi.listPartners, staleTime: Infinity });
}

/** Đổi danh sách mã nhóm thành chuỗi tên nhóm để hiển thị. */
export function useGroupNames() {
  const { data } = usePartnerGroups();
  const names = useMemo(() => new Map((data ?? []).map((g) => [g.code, g.name])), [data]);
  return useCallback((codes: string[]) => codes.map((code) => names.get(code) ?? code).join('; '), [names]);
}

/** Cất hoặc xóa nhóm có thể đổi `groupCodes` của đối tượng nên nạp lại cả hai. */
function useInvalidate() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['partner-groups'] }),
      queryClient.invalidateQueries({ queryKey: ['account-objects'] }),
    ]);
}

export function useSavePartnerGroup() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PartnerGroupInput }) =>
      id ? partnerGroupsApi.update(id, input) : partnerGroupsApi.create(input),
    onSuccess: invalidate,
  });
}

export function useSetPartnerGroupActive() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => partnerGroupsApi.setActive(id, isActive),
    onSuccess: invalidate,
  });
}

export function useDeletePartnerGroup() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => partnerGroupsApi.remove(id), onSuccess: invalidate });
}
