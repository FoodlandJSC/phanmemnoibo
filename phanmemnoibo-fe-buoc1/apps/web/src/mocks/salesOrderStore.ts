import { computeSalesOrderLine, createEmptySalesOrderLine, type SalesOrderInput } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, EMPLOYEES_SEED, ITEMS_SEED } from './catalogSeed';
import { salesStore } from './salesStore';

/** Đơn lưu trong mock; số đã giao, tình trạng, chứng từ bán được tính khi đọc. */
export type StoredSalesOrder = SalesOrderInput & { id: string };

const CODES = ['GAO-ST25', 'DAU-AN-1L', 'NUOC-MAM-500', 'THIT-BA-CHI', 'SUA-TUOI-1L'];

/** Đơn mẫu: bốn đơn đang chờ giao (tạo "Khách đặt" ở Tồn kho), một đơn đã hủy, một đơn tự đặt hoàn thành. */
function seed(): StoredSalesOrder[] {
  return Array.from({ length: 6 }, (_, n) => {
    const date = dayjs().subtract(4 - n, 'day');
    const customer = CUSTOMERS_SEED[n % CUSTOMERS_SEED.length]!;
    const item = ITEMS_SEED.find((i) => i.code === CODES[n % CODES.length])!;
    return {
      id: `so-${n}`,
      orderNo: `DDH${String(210 + n).padStart(4, '0')}`,
      orderDate: date.format(ISO_DATE),
      deliveryDate: n % 2 === 0 ? date.add(3, 'day').format(ISO_DATE) : null,
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.name,
      address: customer.address,
      taxCode: customer.taxCode,
      receiverName: '',
      description: '',
      salesPersonId: EMPLOYEES_SEED[n % EMPLOYEES_SEED.length]!.id,
      paymentTerm: null,
      creditDays: null,
      referenceNote: '',
      quotationId: null,
      calcCost: false,
      deliveryPlace: customer.deliveryPlaces[0]?.address ?? '',
      otherTerms: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      manualStatus: n === 4 ? 'cancelled' : n === 5 ? 'completed' : null,
      lines: [
        computeSalesOrderLine({
          ...createEmptySalesOrderLine(),
          id: `sol-${n + 1}`,
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          warehouseCode: 'KHO01',
          unit: item.unit,
          quantity: 20 + n * 5,
          unitPrice: item.salePrice1,
          vatRate: item.vatRate ?? 0,
        }),
      ],
    };
  });
}

/**
 * Đơn mẫu đã giao qua chứng từ bán mẫu: lấy đúng mặt hàng, giá của chứng từ và gắn dòng chứng từ về dòng đơn.
 * Đơn đầu đặt nhiều hơn số đã giao (đang thực hiện), các đơn còn lại giao đủ.
 */
function linkedSeed(): StoredSalesOrder[] {
  return ['sv-1', 'sv-d1', 'sv-d2', 'sv-d4'].flatMap((voucherId, n): StoredSalesOrder[] => {
    const voucher = salesStore.vouchers.find((v) => v.id === voucherId);
    if (!voucher) return [];
    const date = dayjs(voucher.postingDate).subtract(1, 'day').format(ISO_DATE);
    const lines = voucher.lines.map((line, i) => {
      const id = `sol-l${n + 1}-${i}`;
      line.salesOrderLineId = id;
      return computeSalesOrderLine({
        ...createEmptySalesOrderLine(),
        id,
        itemId: line.itemId,
        itemCode: line.itemCode,
        itemName: line.itemName,
        warehouseCode: line.warehouseCode,
        unit: line.unit,
        quantity: line.quantity + (n === 0 ? 8 : 0),
        unitPrice: line.unitPrice,
        vatRate: line.vatRate,
        discountRate: line.discountRate,
      });
    });
    return [
      {
        ...seed()[0]!,
        id: `so-l${n + 1}`,
        orderNo: `DDH${String(201 + n).padStart(4, '0')}`,
        orderDate: date,
        deliveryDate: voucher.postingDate,
        customerId: voucher.customerId,
        customerCode: voucher.customerCode,
        customerName: voucher.customerName,
        address: voucher.address,
        taxCode: voucher.taxCode,
        salesPersonId: voucher.salesPersonId,
        deliveryPlace: voucher.address,
        manualStatus: null,
        lines,
      },
    ];
  });
}

export const salesOrderStore = { orders: [...seed(), ...linkedSeed()] };
