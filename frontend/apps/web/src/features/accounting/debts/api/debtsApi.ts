import type { DebtKind, DebtRow } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

export const debtsApi = {
  list: (kind: DebtKind, asOf: string) => http.get<DebtRow[]>(`/debts/${kind}${query({ asOf })}`),
};
