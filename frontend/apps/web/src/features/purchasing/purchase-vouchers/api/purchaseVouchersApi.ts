import type {
  OpenOrderLine,
  PurchaseCostVoucher,
  PurchaseCostVoucherParams,
  PurchaseVoucher,
  PurchaseVoucherInput,
  PurchaseVoucherListParams,
} from '@foodland/shared';
import { purchaseOrdersDb } from '@/mocks/purchaseOrdersDb';
import { purchaseVouchersDb } from '@/mocks/audited';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const purchaseVouchersApi = {
  list: (params: PurchaseVoucherListParams): Promise<PurchaseVoucher[]> => purchaseVouchersDb.list(params),
  get: (id: string): Promise<PurchaseVoucher> => purchaseVouchersDb.get(id),
  create: (input: PurchaseVoucherInput): Promise<PurchaseVoucher> => purchaseVouchersDb.create(input),
  update: (id: string, input: PurchaseVoucherInput): Promise<PurchaseVoucher> => purchaseVouchersDb.update(id, input),
  remove: (id: string): Promise<void> => purchaseVouchersDb.remove(id),
  nextNumbers: () => purchaseVouchersDb.nextNumbers(),
  costVouchers: (params: PurchaseCostVoucherParams): Promise<PurchaseCostVoucher[]> => purchaseVouchersDb.costVouchers(params),
  /** Phần còn phải nhận của các đơn mua chưa hoàn thành; chưa chọn nhà cung cấp thì lấy mọi đơn. */
  openOrderLines: async (supplierId?: string): Promise<OpenOrderLine[]> =>
    purchaseOrdersDb.openLines().filter((l) => !supplierId || l.supplierId === supplierId),
};
