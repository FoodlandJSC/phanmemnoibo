import { useQuery } from '@tanstack/react-query';
import { employeesApi } from '../api/employeesApi';

export function useEmployees() {
  return useQuery({ queryKey: ['employees'], queryFn: employeesApi.list, staleTime: Infinity });
}
