import type { SalesOrderInput, SalesOrderListParams } from '@foodland/shared';
import { salesOrdersDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const salesOrdersApi = {
  list: (params: SalesOrderListParams) => salesOrdersDb.list(params),
  get: (id: string) => salesOrdersDb.get(id),
  create: (input: SalesOrderInput) => salesOrdersDb.create(input),
  update: (id: string, input: SalesOrderInput) => salesOrdersDb.update(id, input),
  remove: (id: string) => salesOrdersDb.remove(id),
  nextNo: () => salesOrdersDb.nextNo(),
  /** Dòng đơn còn phải giao. */
  openLines: async () => salesOrdersDb.openLines(),
  /** Dòng báo giá để lập đơn hoặc chứng từ bán. */
  quoteLines: async () => salesOrdersDb.quoteLines(),
};
