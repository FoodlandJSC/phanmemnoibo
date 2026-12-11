import dayjs from '@/shared/lib/dayjs';
import { purchaseStore } from './purchaseStore';

export interface DeliveryRecord {
  shippedAt: string | null;
  deliveredAt: string | null;
  deliverer: string;
  note: string;
  confirmedBy: string;
}

const at = (daysAgo: number, hour: number) => dayjs().subtract(daysAgo, 'day').hour(hour).minute(0).format('YYYY-MM-DDTHH:mm');

const record = (shippedAt: string | null, deliveredAt: string | null, deliverer: string): DeliveryRecord => ({
  shippedAt,
  deliveredAt,
  deliverer,
  note: '',
  confirmedBy: deliveredAt ? 'THUKHO' : '',
});

/** Dữ liệu giả trong bộ nhớ. */
export const deliveryStore = {
  /** Giao hàng theo mã chứng từ bán. */
  records: new Map<string, DeliveryRecord>([
    ['sv-d1', record(at(5, 8), at(5, 11), 'Người giao mẫu 1')],
    ['sv-d2', record(null, at(3, 15), 'Người giao mẫu 2')],
    ['sv-d3', record(at(0, 8), null, 'Người giao mẫu 1')],
  ]),
  /** Người lập chứng từ mua (SQL: `purchase_voucher.created_by`). */
  receivers: new Map<string, string>(purchaseStore.vouchers.map((v) => [v.id, 'THUKHO'])),
};
