import type { DebtKind } from '@foodland/shared';
import { debtsDb } from '@/mocks/debtsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend đọc `v_receivable_outstanding`, `v_payable_outstanding`. */
export const debtsApi = {
  list: (kind: DebtKind, asOf: string) => debtsDb.list(kind, asOf),
};
