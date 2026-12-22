import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { monitorApi } from './api';

const KEY = 'monitor';

/** `every` = chu kỳ tự nạp lại (ms); 0 = tắt tự nạp. Số liệu giám sát không cần giữ cache nên staleTime = 0. */
export const useTarget = () => useQuery({ queryKey: [KEY, 'config'], queryFn: monitorApi.config });
export const useOverview = (window: string, every: number) =>
  useQuery({ queryKey: [KEY, 'overview', window], queryFn: () => monitorApi.overview(window), refetchInterval: every || false, staleTime: 0 });
export const useRequests = (filter: string, every: number) =>
  useQuery({ queryKey: [KEY, 'requests', filter], queryFn: () => monitorApi.requests(filter), refetchInterval: every || false, staleTime: 0 });
export const useRoutes = (window: string, every: number) =>
  useQuery({ queryKey: [KEY, 'routes', window], queryFn: () => monitorApi.routes(window), refetchInterval: every || false, staleTime: 0 });
export const useSlowQueries = (every: number) =>
  useQuery({ queryKey: [KEY, 'slow'], queryFn: monitorApi.slowQueries, refetchInterval: every || false, staleTime: 0 });
export const useDatabase = (every: number) =>
  useQuery({ queryKey: [KEY, 'db'], queryFn: monitorApi.database, refetchInterval: every || false, staleTime: 0 });
export const useChecks = (every: number) =>
  useQuery({ queryKey: [KEY, 'checks'], queryFn: monitorApi.checks, refetchInterval: every || false, staleTime: 0 });
export const useRobotRuns = (every: number) =>
  useQuery({ queryKey: [KEY, 'robot'], queryFn: monitorApi.robotRuns, refetchInterval: every || false, staleTime: 0 });

export const useClients = (window: string, every: number) =>
  useQuery({ queryKey: [KEY, 'clients', window], queryFn: () => monitorApi.clients(window), refetchInterval: every || false, staleTime: 0 });
export const useStaff = (every: number) => useQuery({ queryKey: [KEY, 'staff'], queryFn: monitorApi.staff, refetchInterval: every || false, staleTime: 0 });

export function useShift() {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: [KEY, 'staff'] });
  return {
    start: useMutation({ mutationFn: monitorApi.startShift, onSuccess }),
    stop: useMutation({ mutationFn: monitorApi.stopShift, onSuccess }),
  };
}

export function useResetMonitor() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: monitorApi.reset, onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }) });
}
