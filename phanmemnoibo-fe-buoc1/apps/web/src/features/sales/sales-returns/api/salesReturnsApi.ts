import type { SalesReturn, SalesReturnInput, SalesReturnListParams } from '@foodland/shared';
import { salesReturnsDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const salesReturnsApi = {
  list: (params: SalesReturnListParams) => salesReturnsDb.list(params),
  get: (id: string) => salesReturnsDb.get(id),
  create: (input: SalesReturnInput) => salesReturnsDb.create(input),
  update: (id: string, input: SalesReturnInput) => salesReturnsDb.update(id, input),
  remove: (id: string) => salesReturnsDb.remove(id),
  nextNumbers: () => salesReturnsDb.nextNumbers(),
  /** Dòng chứng từ bán còn nhận lại được. */
  sources: (type: SalesReturn['type'], exceptId?: string) => salesReturnsDb.sources(type, exceptId),
  /** Các lần xuất bán có lô, để chọn "Số phiếu xuất". */
  soldIssues: () => salesReturnsDb.soldIssues(),
};
