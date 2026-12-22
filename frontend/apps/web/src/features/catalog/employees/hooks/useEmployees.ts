import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountObjectInput } from '@foodland/shared';
import { employeesApi } from '../api/employeesApi';

/** Khóa bắt đầu bằng 'account-objects' vì nhân viên có thể đồng thời là khách hàng, NCC. */
export function useEmployees() {
  return useQuery({ queryKey: ['account-objects', 'employees'], queryFn: employeesApi.list, staleTime: Infinity });
}

export function useSaveEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AccountObjectInput }) =>
      id ? employeesApi.update(id, input) : employeesApi.create(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account-objects'] }),
  });
}

export function useDeleteEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => employeesApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account-objects'] }),
  });
}

/** Gán khách cho nhân viên chăm sóc; khách hàng và nhân viên cùng nạp lại. */
export function useAssignCustomers(employeeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { add?: string[]; remove?: string[] }) => employeesApi.assignCustomers(employeeId, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['account-objects'] }),
  });
}
