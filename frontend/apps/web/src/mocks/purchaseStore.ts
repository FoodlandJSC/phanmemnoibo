import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import {
  allocateShipping,
  computeLine,
  computeTotals,
  computeVoucherLine,
  createEmptyVoucherLine,
  PAYMENT_TERMS,
  type PurchaseOrder,
  type PurchaseOrderLine,
  type PurchaseOrderManualStatus,
  purchaseCostTotal,
  type PurchaseVoucher,
} from '@foodland/shared';
import { EMPLOYEES_SEED, EXTRA_ITEMS_SEED, ITEMS_SEED, SUPPLIERS_SEED, WAREHOUSES_SEED } from './catalogSeed';
import { inventoryDb } from './inventoryDb';
import { mulberry32, pick } from './random';

/** Đơn mua lưu trong mock; số nhận, tình trạng, chứng từ tham chiếu được tính khi đọc. */
export type StoredOrder = Omit<PurchaseOrder, 'status' | 'hasPurchaseVoucher' | 'voucherNos'>;

const ORDER_COUNT = 90;

function seed() {
  const rnd = mulberry32(20261120);
  const today = dayjs();
  const orders: StoredOrder[] = [];
  const vouchers: PurchaseVoucher[] = [];

  for (let i = 0; i < ORDER_COUNT; i++) {
    const supplier = pick(rnd, SUPPLIERS_SEED);
    const roll = rnd();
    const manualStatus: PurchaseOrderManualStatus | null = roll > 0.8 && roll <= 0.85 ? 'cancelled' : null;
    // Tỷ lệ đã nhận hàng: đủ, một nửa (giao thiếu) hoặc chưa nhận.
    const received = roll > 0.85 ? 0.5 : roll > 0.3 && !manualStatus ? 1 : 0;
    const warehouse = pick(rnd, WAREHOUSES_SEED);
    const term = pick(rnd, PAYMENT_TERMS);
    const buyer = pick(rnd, EMPLOYEES_SEED);
    const lineCount = 1 + Math.floor(rnd() * 4);
    const orderDate = today.subtract(Math.floor(i * 1.3), 'day');

    const lines: PurchaseOrderLine[] = Array.from({ length: lineCount }, (_, k) => {
      const item = pick(rnd, ITEMS_SEED);
      const quantity = 5 + Math.floor(rnd() * 95);
      return computeLine({
        id: `pol-${i}-${k}`,
        itemCode: item.code,
        itemName: item.name,
        specCode: '',
        unit: item.unit,
        quantity,
        receivedQuantity: 0,
        unitPriceAfterTax: 0,
        unitPrice: item.purchasePrice,
        amount: 0,
        discountRate: rnd() > 0.8 ? 2 : 0,
        discountAmount: 0,
        vatRate: item.vatRate ?? 0,
        vatAmount: 0,
        warehouseCode: warehouse.code,
        expectedDate: orderDate.add(3, 'day').format(ISO_DATE),
      });
    });

    const order: StoredOrder = {
      id: `po-${i}`,
      orderNo: `DMH${10000 + ORDER_COUNT - i}`,
      orderDate: orderDate.format(ISO_DATE),
      deliveryDate: orderDate.add(3, 'day').format(ISO_DATE),
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      supplierAddress: supplier.address,
      supplierTaxCode: supplier.taxCode,
      description: `Mua hàng từ ${supplier.name}`,
      buyerId: buyer.id,
      paymentTerm: term.code,
      creditDays: term.creditDays,
      currencyCode: 'VND',
      exchangeRate: 1,
      deliveryPlace: '',
      otherTerms: '',
      cukcukNo: '',
      manualStatus,
      totalAmount: computeTotals(lines).payableAmount,
      lines,
    };
    orders.push(order);

    if (received === 0) continue;
    const receivedDate = orderDate.add(3, 'day').isAfter(today) ? today : orderDate.add(3, 'day');
    const date = receivedDate.format(ISO_DATE);
    vouchers.push({
      id: `pv-${i}`,
      type: 'stock',
      isPaid: false,
      paymentMethod: 'cash',
      invoiceMode: 'attached',
      voucherNo: `NK0${20000 + ORDER_COUNT - i}`,
      postingDate: date,
      voucherDate: date,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      supplierAddress: supplier.address,
      supplierTaxCode: supplier.taxCode,
      deliverer: '',
      description: `Nhập hàng theo ${order.orderNo}`,
      buyerId: buyer.id,
      attached: '',
      cashNo: '',
      cashPostingDate: date,
      cashDate: date,
      receiver: '',
      payReason: 'Chi tiền mua hàng',
      invoiceForm: '',
      invoiceSeries: '',
      invoiceNo: '',
      invoiceDate: date,
      paymentTerm: term.code,
      creditDays: term.creditDays,
      dueDate: term.creditDays === null ? null : receivedDate.add(term.creditDays, 'day').format(ISO_DATE),
      currencyCode: 'VND',
      exchangeRate: 1,
      // Nửa số chứng từ mẫu có phí vận chuyển, thỉnh thoảng trả riêng cho bên vận chuyển.
      shippingFee: i % 2 === 0 ? 50_000 + (i % 5) * 30_000 : 0,
      shippingPayee: i % 6 === 0 ? 'carrier' : 'supplier',
      costLinks: [],
      costBasis: 'value',
      lines: allocateShipping(lines.map((line) =>
        computeVoucherLine({
          ...createEmptyVoucherLine(),
          id: `pvl-${line.id}`,
          itemId: ITEMS_SEED.find((item) => item.code === line.itemCode)!.id,
          itemCode: line.itemCode,
          itemName: line.itemName,
          unit: line.unit,
          warehouseCode: line.warehouseCode,
          debitAccount: '1561',
          creditAccount: '331',
          quantity: received === 1 ? line.quantity : Math.floor(line.quantity * received),
          unitPrice: line.unitPrice,
          discountRate: line.discountRate,
          vatRate: line.vatRate,
          purchaseOrderLineId: line.id,
          purchaseOrderNo: order.orderNo,
        }),
      ), i % 2 === 0 ? 50_000 + (i % 5) * 30_000 : 0),
    });
  }
  vouchers.push(...sampleStockVouchers());
  vouchers.push(...sampleCostVouchers(vouchers));
  return { orders, vouchers };
}

/**
 * Vài chứng từ mua mẫu đứng sau các lô tồn mẫu, để chọn được ở "Nhập số CT mua hàng" khi trả lại hàng.
 */
function sampleStockVouchers(): PurchaseVoucher[] {
  const codes = ['GAO-ST25', 'NUOC-MAM-500', 'DAU-AN-1L'];
  return codes.flatMap((code, n) => {
    const item = ITEMS_SEED.find((i) => i.code === code)!;
    const lot = inventoryDb.lots().find((l) => l.itemId === item.id && inventoryDb.remainingOf(l) > 0);
    if (!lot) return [];
    const supplier = SUPPLIERS_SEED[n % SUPPLIERS_SEED.length]!;
    const id = `pv-sample-${n}`;
    inventoryDb.adoptLot(lot.id, id);
    const vatRate = item.vatRate ?? 0;
    const line = computeVoucherLine({
      ...createEmptyVoucherLine(),
      id: `${id}-line`,
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      unit: item.unit,
      warehouseCode: lot.warehouseCode,
      debitAccount: '1561',
      creditAccount: '331',
      quantity: lot.quantity,
      unitPrice: Math.round(lot.unitCost / (1 + vatRate / 100)),
      vatRate,
      expiryDate: lot.expiryDate,
    });
    const date = lot.receiptDate;
    return {
      id,
      type: 'stock' as const,
      isPaid: false,
      paymentMethod: 'cash' as const,
      invoiceMode: 'attached' as const,
      voucherNo: lot.receiptNo,
      postingDate: date,
      voucherDate: date,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      supplierAddress: supplier.address,
      supplierTaxCode: supplier.taxCode,
      deliverer: '',
      description: `Mua hàng từ ${supplier.name}`,
      buyerId: null,
      attached: '',
      cashNo: '',
      cashPostingDate: date,
      cashDate: date,
      receiver: '',
      payReason: 'Chi tiền mua hàng',
      invoiceForm: '',
      invoiceSeries: '',
      invoiceNo: `000${1201 + n}`,
      invoiceDate: date,
      paymentTerm: null,
      creditDays: null,
      dueDate: n % 3 === 0 ? null : dayjs(date).add(30, 'day').format(ISO_DATE),
      currencyCode: 'VND',
      exchangeRate: 1,
      shippingFee: 0,
      shippingPayee: 'supplier' as const,
      costLinks: [],
      costBasis: 'value' as const,
      lines: [line],
    };
  });
}

/**
 * Vài chứng từ chi phí mua hàng mẫu (mua không qua kho, dịch vụ ghi TK 1562) để thử tab "Chi phí". Chứng từ đầu tiên đã
 * được phân bổ một nửa vào một chứng từ nhập kho mẫu, để báo cáo "Tình hình phân bổ chi phí mua hàng" có dòng chênh lệch.
 */
function sampleCostVouchers(stock: PurchaseVoucher[]): PurchaseVoucher[] {
  const service = EXTRA_ITEMS_SEED.find((i) => i.code === 'DV-GIAO-HANG')!;
  const today = dayjs();
  const costs = [
    { supplier: SUPPLIERS_SEED[0]!, price: 1_200_000, ago: 6, note: 'Cước vận chuyển hàng về kho' },
    { supplier: SUPPLIERS_SEED[1]!, price: 800_000, ago: 4, note: 'Phí bốc xếp, vận chuyển lô hàng' },
    { supplier: SUPPLIERS_SEED[2]!, price: 450_000, ago: 2, note: 'Phí giao hàng nội thành' },
  ];
  const vouchers = costs.map(({ supplier, price, ago, note }, n): PurchaseVoucher => {
    const date = today.subtract(ago, 'day').format(ISO_DATE);
    const id = `pv-cost-${n}`;
    return {
      id,
      type: 'direct',
      isPaid: false,
      paymentMethod: 'cash',
      invoiceMode: 'attached',
      voucherNo: `CPMH${String(n + 1).padStart(4, '0')}`,
      postingDate: date,
      voucherDate: date,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      supplierAddress: supplier.address,
      supplierTaxCode: supplier.taxCode,
      deliverer: '',
      description: note,
      buyerId: null,
      attached: '',
      cashNo: '',
      cashPostingDate: date,
      cashDate: date,
      receiver: '',
      payReason: 'Chi tiền mua hàng',
      invoiceForm: '',
      invoiceSeries: '',
      invoiceNo: `00${5100 + n}`,
      invoiceDate: date,
      paymentTerm: null,
      creditDays: null,
      dueDate: dayjs(date).add(15, 'day').format(ISO_DATE),
      currencyCode: 'VND',
      exchangeRate: 1,
      shippingFee: 0,
      shippingPayee: 'supplier',
      costLinks: [],
      costBasis: 'value',
      lines: [
        computeVoucherLine({
          ...createEmptyVoucherLine(),
          id: `${id}-line`,
          itemId: service.id,
          itemCode: service.code,
          itemName: service.name,
          unit: 'Chuyến',
          debitAccount: '1562',
          creditAccount: '331',
          quantity: 1,
          unitPrice: price,
          vatRate: 8,
        }),
      ],
    };
  });
  const target = stock.find((v) => v.type === 'stock' && v.lines.length > 1 && v.lines.every((l) => l.itemId));
  if (target) {
    const amount = Math.round(purchaseCostTotal(vouchers[0]!) / 2);
    target.costLinks = [{ costVoucherId: vouchers[0]!.id, amount }];
    target.lines = allocateShipping(target.lines, target.shippingFee, amount, target.costBasis);
  }
  return vouchers;
}

/** Dữ liệu giả trong bộ nhớ, dùng chung cho đơn mua và chứng từ mua. */
export const purchaseStore = seed();
