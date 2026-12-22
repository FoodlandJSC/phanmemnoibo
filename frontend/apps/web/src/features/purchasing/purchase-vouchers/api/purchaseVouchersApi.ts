import type {
  OpenOrderLine,
  PurchaseCostVoucher,
  PurchaseCostVoucherParams,
  PurchaseVoucher,
  PurchaseVoucherInput,
  PurchaseVoucherListParams,
} from '@foodland/shared';
import { http, query } from '@/shared/api/http';

interface PurchaseVouchersApi {
  list: (params: PurchaseVoucherListParams) => Promise<PurchaseVoucher[]>;
  get: (id: string) => Promise<PurchaseVoucher>;
  create: (input: PurchaseVoucherInput) => Promise<PurchaseVoucher>;
  update: (id: string, input: PurchaseVoucherInput) => Promise<PurchaseVoucher>;
  remove: (id: string) => Promise<void>;
  nextNumbers: () => Promise<{ voucherNo: string; cashNo: string }>;
  costVouchers: (params: PurchaseCostVoucherParams) => Promise<PurchaseCostVoucher[]>;
  /** Phần còn phải nhận của các đơn mua chưa hoàn thành; chưa chọn nhà cung cấp thì lấy mọi đơn. */
  openOrderLines: (supplierId?: string) => Promise<OpenOrderLine[]>;
}

export const purchaseVouchersApi: PurchaseVouchersApi = {
      list: ({ from, to }) => http.get<PurchaseVoucher[]>(`/purchase-vouchers${query({ from, to })}`),
      get: (id) => http.get<PurchaseVoucher>(`/purchase-vouchers/${id}`),
      create: (input) => http.post<PurchaseVoucher>('/purchase-vouchers', input),
      update: (id, input) => http.put<PurchaseVoucher>(`/purchase-vouchers/${id}`, input),
      remove: (id) => http.delete(`/purchase-vouchers/${id}`),
      nextNumbers: () => http.get('/purchase-vouchers/next-numbers'),
      costVouchers: ({ from, to, supplierId, ids, exceptVoucherId }) =>
        http.get<PurchaseCostVoucher[]>(`/purchase-vouchers/cost-vouchers${query({ from, to, supplierId, ids: ids?.join(','), exceptVoucherId })}`),
      openOrderLines: async (supplierId) => {
        const lines = await http.get<OpenOrderLine[]>('/purchase-orders/open-lines');
        return lines.filter((l) => !supplierId || l.supplierId === supplierId);
      },
    };
