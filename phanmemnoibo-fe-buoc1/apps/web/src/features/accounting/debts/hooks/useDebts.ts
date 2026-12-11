import { useQuery } from '@tanstack/react-query';
import type { DebtKind } from '@foodland/shared';
import { debtsApi } from '../api/debtsApi';

export function useDebts(kind: DebtKind, asOf: string) {
  return useQuery({ queryKey: ['debts', kind, asOf], queryFn: () => debtsApi.list(kind, asOf), staleTime: 0 });
}
