import {
  EXPIRY_WARNING_MONTHS,
  isSaleIssue,
  type ISODate,
  type StockDetail,
  type StockRow,
  type StockWarning,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { accountObjectsDb } from './accountObjectsDb';
import { warehousesDb } from './warehousesDb';
import { delay } from './delay';
import { inventoryDb } from './inventoryDb';
import { lotCost, NO_COST, purchasesOf } from './purchaseCost';
import { itemsDb } from './itemsDb';
import { purchaseOrdersDb } from './purchaseOrdersDb';
import { quotationStore } from './quotationStore';
import { salesOrdersDb } from './salesOrdersDb';
import { salesStore } from './salesStore';

/** Mô phỏng truy vấn tồn kho của backend (tương ứng `v_stock_on_hand`, `v_stock_layer`). */
const sum = <T>(list: T[], of: (row: T) => number) => list.reduce((total, row) => total + of(row), 0);

/** Lọc theo kho; danh sách rỗng nghĩa là mọi kho. */
const inWarehouses = (codes: string[]) => (row: { warehouseCode: string }) =>
  codes.length === 0 || codes.includes(row.warehouseCode);

/** Số lượng khách đặt chưa giao theo từng dòng đơn đặt hàng. */
const openSalesOrders = () => salesOrdersDb.openForStock();

/** Giá bán thực tế (chưa thuế) trong khoảng ngày: dòng xuất bán, và chứng từ bán không kiêm phiếu xuất. */
function salePricesOf(itemId: string, unit: string, warehouseCodes: string[], from: ISODate, to: ISODate): number[] {
  const here = inWarehouses(warehouseCodes);
  const inRange = (date: ISODate) => date >= from && date <= to;
  const issued = inventoryDb
    .issues()
    .filter((x) => x.itemId === itemId && isSaleIssue(x) && here(x) && inRange(x.date))
    .map((x) => x.salePrice);
  const notIssued = salesStore.vouchers
    .filter((v) => !v.isIssueStock && inRange(v.voucherDate))
    .flatMap((v) => v.lines.filter((l) => l.itemId === itemId && l.unit === unit && !l.isPromotion && here(l)).map((l) => l.unitPrice));
  // Hàng khuyến mại giá 0 không tính.
  return [...issued, ...notIssued].filter((price) => price > 0);
}

export const stockDb = {
  async overview(warehouseCodes: string[], priceFrom: ISODate, priceTo: ISODate): Promise<StockRow[]> {
    await delay(80);
    const items = await itemsDb.list();
    const here = inWarehouses(warehouseCodes);
    const lots = inventoryDb.lots().filter(here);
    const issues = inventoryDb.issues().filter(here);
    const ordered = openSalesOrders().filter(here);
    const incoming = purchaseOrdersDb.incomingLines().filter(here);
    const todayIso = dayjs().format(ISO_DATE);
    const warnUntil = dayjs().add(EXPIRY_WARNING_MONTHS, 'month').format(ISO_DATE);

    return items
      .filter((item) => item.type === 'goods' || item.type === 'product')
      .map((item): StockRow => {
        const itemLots = lots
          .filter((l) => l.itemId === item.id)
          .map((l) => ({ ...l, remaining: inventoryDb.remainingOf(l) }));
        const itemIssues = issues.filter((x) => x.itemId === item.id);
        const waiting = sum(itemIssues.filter((x) => !x.lotId), (x) => x.quantity);
        const quantity = sum(itemLots, (l) => l.remaining) - waiting;
        const orderedQuantity = sum(ordered.filter((o) => o.itemId === item.id), (o) => o.remaining);
        const expiries = itemLots.filter((l) => l.remaining > 0 && l.expiryDate).map((l) => l.expiryDate as string);
        const nearestExpiry = expiries.sort()[0] ?? null;

        const [lastPurchase] = purchasesOf(item.id, item.unit, warehouseCodes);
        // Chưa có chứng từ mua (hàng tồn đầu kỳ) thì chỉ biết giá nhập của lô mới nhất.
        const lastLot = [...itemLots].sort((a, b) => b.receiptDate.localeCompare(a.receiptDate))[0];
        const salePrices = salePricesOf(item.id, item.unit, warehouseCodes, priceFrom, priceTo);

        const warnings: StockWarning[] = [];
        if (quantity === 0) warnings.push('out');
        if (quantity < 0) warnings.push('negative');
        if (waiting > 0) warnings.push('waiting');
        if (item.minStock > 0 && quantity < item.minStock) warnings.push('belowMin');
        if (expiries.some((d) => d < todayIso)) warnings.push('expired');
        if (expiries.some((d) => d >= todayIso && d <= warnUntil)) warnings.push('expiring');

        return {
          id: item.id,
          code: item.code,
          name: item.name,
          unit: item.unit,
          categoryCodes: item.categoryCodes,
          quantity,
          waitingQuantity: waiting,
          orderedQuantity,
          availableQuantity: quantity - orderedQuantity,
          incomingQuantity: sum(incoming.filter((l) => l.itemCode === item.code), (l) => l.quantity),
          nearestExpiry,
          value: sum(itemLots, (l) => inventoryDb.valueOf(l, l.remaining)),
          minStock: item.minStock,
          costBeforeTax: lastPurchase?.costBeforeTax ?? null,
          costTax: lastPurchase?.costTax ?? null,
          costShipping: lastPurchase?.costShipping ?? null,
          cost: lastPurchase?.cost ?? lastLot?.unitCost ?? null,
          fixedSalePrice: item.fixedSalePrice,
          salePrice1: item.salePrice1,
          minSalePrice: salePrices.length ? Math.min(...salePrices) : null,
          maxSalePrice: salePrices.length ? Math.max(...salePrices) : null,
          warnings,
        };
      })
      // Hàng đã ngừng theo dõi chỉ hiện khi còn tồn.
      .filter((row) => row.quantity !== 0 || items.some((i) => i.id === row.id && i.isActive));
  },

  async detail(itemId: string, warehouseCodes: string[]): Promise<StockDetail> {
    await delay(60);
    const item = (await itemsDb.list()).find((i) => i.id === itemId);
    const here = inWarehouses(warehouseCodes);
    const lots = inventoryDb
      .lots()
      .filter((l) => l.itemId === itemId && here(l))
      .map((l) => {
        const remaining = inventoryDb.remainingOf(l);
        return { ...l, ...(lotCost(l) ?? NO_COST), remaining, value: inventoryDb.valueOf(l, remaining) };
      });
    const issues = inventoryDb.issues().filter((x) => x.itemId === itemId && here(x));
    const customers = new Map((await accountObjectsDb.list()).map((o) => [o.id, o.name]));

    const warehouses = warehousesDb.all().filter((w) => here({ warehouseCode: w.code }))
      .map((w) => {
        const own = lots.filter((l) => l.warehouseCode === w.code);
        const waiting = sum(issues.filter((x) => x.warehouseCode === w.code && !x.lotId), (x) => x.quantity);
        return {
          id: w.id,
          warehouseCode: w.code,
          warehouseName: w.name,
          quantity: sum(own, (l) => l.remaining) - waiting,
          waitingQuantity: waiting,
          value: sum(own, (l) => l.value),
        };
      })
      .filter((w) => w.quantity !== 0 || w.waitingQuantity !== 0 || w.value !== 0);

    let balance = 0;
    // Chuyển kho không phải nhập, xuất: xem tất cả kho thì hai đầu triệt tiêu nên bỏ; lọc kho thì hiện phần đi, đến của kho đó.
    const showTransfers = warehouseCodes.length > 0;
    const movements = [
      ...lots
        .filter((l) => !l.transferNo || showTransfers)
        .map((l) => ({
          id: l.id,
          date: l.receiptDate,
          docNo: l.transferNo ?? l.receiptNo,
          description: l.transferNo ? 'Chuyển kho đến' : (l.description ?? 'Nhập mua hàng'),
          warehouseCode: l.warehouseCode,
          inQuantity: l.quantity,
          outQuantity: 0,
        })),
      ...issues
        .filter((x) => x.kind !== 'transfer' || showTransfers)
        .map((x) => ({
          id: x.id,
          date: x.date,
          docNo: x.docNo,
          description: x.isPurchaseReturn
            ? `Trả lại hàng mua ${customers.get(x.customerId) ?? ''}`
            : x.kind === 'transfer'
              ? 'Chuyển kho đi'
              : x.kind === 'other'
                ? `Xuất kho khác ${customers.get(x.customerId) ?? ''}`.trim()
                : `Xuất bán ${customers.get(x.customerId) ?? ''}${x.lotId ? '' : ' (chờ hàng về)'}`,
          warehouseCode: x.warehouseCode,
          inQuantity: 0,
          outQuantity: x.quantity,
        })),
    ]
      // Cùng ngày thì nhập trước xuất.
      .sort((a, b) => a.date.localeCompare(b.date) || b.inQuantity - a.inQuantity)
      .map((m) => {
        balance += m.inQuantity - m.outQuantity;
        return { ...m, balance };
      });

    return {
      purchases: item ? purchasesOf(itemId, item.unit, warehouseCodes) : [],
      quotes: quotationStore.quotes
        .flatMap((q) =>
          q.lines
            .filter((l) => l.itemId === itemId && !l.isPromotion)
            .map((l) => ({ id: `${q.id}|${l.id}`, date: q.quoteDate, quoteNo: q.quoteNo, customerName: q.customerName, unit: l.unit, price: l.unitPrice, validUntil: q.validUntil })),
        )
        .sort((a, b) => b.date.localeCompare(a.date) || b.quoteNo.localeCompare(a.quoteNo)),
      warehouses,
      // Lô hết hạn sớm nhất lên đầu để xuất trước; lô không có hạn xếp cuối.
      lots: lots
        // Lô tồn đầu kỳ âm, hoặc hết số lượng mà còn giá trị, vẫn hiện để cộng khớp với tổng.
        .filter((l) => l.remaining !== 0 || l.value !== 0)
        .sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') || a.receiptDate.localeCompare(b.receiptDate)),
      movements,
      sales: issues
        .filter(isSaleIssue)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((x) => ({
          id: x.id,
          date: x.date,
          docNo: x.docNo,
          customerName: customers.get(x.customerId) ?? '',
          quantity: x.quantity,
          salePrice: x.salePrice,
          amount: x.quantity * x.salePrice,
        })),
      pending: [
        ...purchaseOrdersDb
          .incomingLines()
          .filter((l) => l.itemCode === item?.code && here(l))
          .map((l) => ({
            id: l.id,
            kind: 'incoming' as const,
            orderNo: l.orderNo,
            orderDate: l.orderDate,
            partnerName: l.supplierName,
            quantity: l.quantity,
          })),
        ...openSalesOrders()
          .filter((o) => o.itemId === itemId && here(o))
          .map((o) => ({
            id: o.id,
            kind: 'customer' as const,
            orderNo: o.orderNo,
            orderDate: o.orderDate,
            partnerName: customers.get(o.customerId) ?? '',
            quantity: o.remaining,
          })),
      ],
    };
  },
};
