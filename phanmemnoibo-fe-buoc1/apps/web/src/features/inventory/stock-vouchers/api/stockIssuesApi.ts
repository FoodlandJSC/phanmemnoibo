import type { StockIssueDocInput } from '@foodland/shared';
import { stockIssuesDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const stockIssuesApi = {
  get: (id: string) => stockIssuesDb.get(id),
  create: (input: StockIssueDocInput) => stockIssuesDb.create(input),
  update: (id: string, input: StockIssueDocInput) => stockIssuesDb.update(id, input),
  remove: (id: string) => stockIssuesDb.remove(id),
  nextNo: () => stockIssuesDb.nextNo(),
};
