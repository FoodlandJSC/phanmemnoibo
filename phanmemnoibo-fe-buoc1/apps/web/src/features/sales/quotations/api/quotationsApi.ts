import type { QuotationInput, QuotationListParams } from '@foodland/shared';
import { quotationsDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const quotationsApi = {
  list: (params: QuotationListParams) => quotationsDb.list(params),
  get: (id: string) => quotationsDb.get(id),
  create: (input: QuotationInput) => quotationsDb.create(input),
  update: (id: string, input: QuotationInput) => quotationsDb.update(id, input),
  remove: (id: string) => quotationsDb.remove(id),
  nextNo: () => quotationsDb.nextNo(),
};
