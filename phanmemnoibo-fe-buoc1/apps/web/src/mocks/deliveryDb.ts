import {
  isSalesIssued,
  salesNumberOf,
  type Arrival,
  type DeliveryConfirmInput,
  type SalesVoucher,
  type Shipment,
  type ShipmentStatus,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { accountObjectsDb } from './accountObjectsDb';
import { addAudit } from './auditStore';
import { clone, delay } from './delay';
import { deliveryStore } from './deliveryStore';
import { itemsDb } from './itemsDb';
import { purchaseStore } from './purchaseStore';
import { salesStore } from './salesStore';
import { sessionUser } from './userStore';

/** Chỉ gọi cho chứng từ đã xuất đủ hàng. */
function statusOf(voucher: SalesVoucher): ShipmentStatus {
  const record = deliveryStore.records.get(voucher.id);
  if (!record) return 'ready';
  return record.deliveredAt ? 'delivered' : 'shipping';
}

function find(id: string): SalesVoucher {
  const found = salesStore.vouchers.find((v) => v.id === id);
  if (!found) throw new Error('Không tìm thấy chứng từ bán, hãy nạp lại.');
  return found;
}

const audit = (voucher: SalesVoucher, detail: string) =>
  addAudit({ object: 'Giao nhận', action: 'edit', reference: salesNumberOf(voucher), detail });

export const deliveryDb = {
  async shipments(): Promise<Shipment[]> {
    await delay();
    const [partners, items] = await Promise.all([accountObjectsDb.list(), itemsDb.list()]);
    const partnerOf = new Map(partners.map((p) => [p.id, p]));
    const goods = new Set(items.filter((i) => i.type === 'goods' || i.type === 'product').map((i) => i.id));
    const vouchers = salesStore.vouchers.filter(isSalesIssued).map((v): Shipment => {
      const record = deliveryStore.records.get(v.id);
      return {
        id: v.id,
        voucherNo: salesNumberOf(v),
        voucherDate: v.voucherDate,
        customerName: v.customerName,
        phone: partnerOf.get(v.customerId)?.phone ?? '',
        address: v.deliveryPlace || v.address,
        salesPersonName: partnerOf.get(v.salesPersonId ?? '')?.name ?? '',
        status: statusOf(v),
        deliverer: record?.deliverer ?? '',
        shippedAt: record?.shippedAt ?? null,
        deliveredAt: record?.deliveredAt ?? null,
        note: record?.note ?? '',
        confirmedBy: record?.confirmedBy ?? '',
        lines: v.lines
          .filter((l) => goods.has(l.itemId))
          .map((l) => ({ id: l.id, itemCode: l.itemCode, itemName: l.itemName, unit: l.unit, quantity: l.quantity, warehouseCode: l.warehouseCode })),
      };
    });
    return clone(
      vouchers
        // Chứng từ chỉ có dịch vụ thì không có gì để giao.
        .filter((s) => s.lines.length > 0)
        .sort((a, b) => b.voucherDate.localeCompare(a.voucherDate) || b.voucherNo.localeCompare(a.voucherNo)),
    );
  },

  async confirm({ ids, status, at, deliverer, note }: DeliveryConfirmInput): Promise<void> {
    await delay();
    if (!deliverer.trim()) throw new Error('Nhập người giao.');
    const vouchers = ids.map(find);
    for (const v of vouchers) {
      if (!isSalesIssued(v)) throw new Error(`${salesNumberOf(v)}: chưa xuất đủ hàng, hãy nạp lại.`);
      const current = statusOf(v);
      const allowed = status === 'shipping' ? current === 'ready' : current === 'ready' || current === 'shipping';
      if (!allowed) throw new Error(`${salesNumberOf(v)}: trạng thái đã thay đổi, hãy nạp lại.`);
      const shippedAt = deliveryStore.records.get(v.id)?.shippedAt;
      if (shippedAt && at < shippedAt) throw new Error(`${salesNumberOf(v)}: không được trước thời điểm bắt đầu giao.`);
      if (at.slice(0, 10) < v.voucherDate) throw new Error(`${salesNumberOf(v)}: thời điểm giao không được trước ngày chứng từ.`);
    }
    const user = sessionUser()?.profile.userCode ?? '';
    const delivered = status === 'delivered';
    for (const v of vouchers) {
      const previous = deliveryStore.records.get(v.id);
      deliveryStore.records.set(v.id, {
        shippedAt: delivered ? (previous?.shippedAt ?? null) : at,
        deliveredAt: delivered ? at : null,
        deliverer: deliverer.trim(),
        note: note.trim() || (previous?.note ?? ''),
        confirmedBy: delivered ? user : '',
      });
      audit(v, `${delivered ? 'Giao xong' : 'Bắt đầu giao'}. Người giao: ${deliverer.trim()}.`);
    }
  },

  /** Lùi một bước khi bấm nhầm; ai hủy được ghi ở Nhật ký truy cập. */
  async revert(id: string): Promise<void> {
    await delay();
    const voucher = find(id);
    const record = deliveryStore.records.get(id);
    if (!record) throw new Error('Chưa có lần xác nhận nào để hủy.');
    const wasDelivered = record.deliveredAt !== null;
    if (wasDelivered && record.shippedAt) deliveryStore.records.set(id, { ...record, deliveredAt: null, confirmedBy: '' });
    else deliveryStore.records.delete(id);
    audit(voucher, `Hủy xác nhận "${wasDelivered ? 'Giao xong' : 'Bắt đầu giao'}".`);
  },

  async arrivals(): Promise<Arrival[]> {
    await delay();
    const today = dayjs().format(ISO_DATE);
    const receiversOf = (voucherIds: string[]) => [...new Set(voucherIds.map((id) => deliveryStore.receivers.get(id) ?? ''))].filter(Boolean).join(', ');
    // Mua thẳng, không lập đơn trước: hàng đã về nên vẫn hiện cho mọi người biết.
    const withoutOrder = purchaseStore.vouchers
      .filter((v) => v.type === 'stock')
      .flatMap((v) =>
        v.lines
          .filter((l) => !l.purchaseOrderLineId)
          .map(
            (l): Arrival => ({
              id: `${v.id}|${l.id}`,
              orderNo: '',
              orderDate: null,
              supplierName: v.supplierName,
              itemCode: l.itemCode,
              itemName: l.itemName,
              unit: l.unit,
              quantity: null,
              receivedQuantity: l.quantity,
              expectedDate: null,
              arrivedDate: v.voucherDate,
              receiptNos: v.voucherNo,
              confirmedBy: receiversOf([v.id]),
              status: 'done',
              overdue: false,
            }),
          ),
      );
    const ordered = purchaseStore.orders
      .filter((order) => order.manualStatus !== 'cancelled')
      .flatMap((order) =>
        order.lines.map((line): Arrival => {
          let receivedQuantity = 0;
          let arrivedDate: string | null = null;
          const receiptNos = new Set<string>();
          const voucherIds: string[] = [];
          for (const voucher of purchaseStore.vouchers) {
            for (const received of voucher.lines) {
              if (received.purchaseOrderLineId !== line.id) continue;
              receivedQuantity += received.quantity;
              receiptNos.add(voucher.voucherNo);
              voucherIds.push(voucher.id);
              if (!arrivedDate || voucher.voucherDate > arrivedDate) arrivedDate = voucher.voucherDate;
            }
          }
          const status = receivedQuantity >= line.quantity ? 'done' : receivedQuantity > 0 ? 'partial' : 'waiting';
          const expectedDate = line.expectedDate ?? order.deliveryDate;
          return {
            id: line.id,
            orderNo: order.orderNo,
            orderDate: order.orderDate,
            supplierName: order.supplierName,
            itemCode: line.itemCode,
            itemName: line.itemName,
            unit: line.unit,
            quantity: line.quantity,
            receivedQuantity,
            expectedDate,
            arrivedDate,
            receiptNos: [...receiptNos].join(', '),
            confirmedBy: receiversOf(voucherIds),
            status,
            overdue: status !== 'done' && expectedDate !== null && expectedDate < today,
          };
        }),
      );
    // Hàng chưa về đủ lên đầu, đơn mới đặt trước (vừa thêm là thấy); hàng đã về thì mới về trước.
    return [...ordered, ...withoutOrder].sort((a, b) => {
      if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      if (a.status === 'done') return (b.arrivedDate ?? '').localeCompare(a.arrivedDate ?? '');
      return (b.orderDate ?? '').localeCompare(a.orderDate ?? '') || b.orderNo.localeCompare(a.orderNo);
    });
  },
};
