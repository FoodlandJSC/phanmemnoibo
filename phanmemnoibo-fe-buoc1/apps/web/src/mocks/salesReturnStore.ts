import { computeSalesReturnLine, createEmptySalesReturnLine, type SalesReturn } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, ITEMS_SEED } from './catalogSeed';

/** Một chứng từ mẫu không nhập kho, để danh sách không trống và tồn mẫu không đổi. */
function seed(): SalesReturn[] {
  const date = dayjs().subtract(3, 'day').format(ISO_DATE);
  const customer = CUSTOMERS_SEED[1]!;
  const item = ITEMS_SEED.find((i) => i.code === 'DAU-AN-1L')!;
  return [
    {
      id: 'srt-sample',
      type: 1,
      settlement: 'offsetDebt',
      isStockIn: false,
      priceMode: 'fromIssue',
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.name,
      address: customer.address,
      taxCode: customer.taxCode,
      partnerId: null,
      partnerName: '',
      salesPersonId: null,
      attached: '',
      referenceNote: '',
      postingDate: date,
      voucherDate: date,
      description: 'Khách trả lại hàng không đúng quy cách',
      debitNo: 'BTL0001',
      cashNo: '',
      receiver: '',
      receiptNo: '',
      deliverer: '',
      invoiceForm: '',
      invoiceSeries: '',
      invoiceNo: '',
      invoiceDate: null,
      currencyCode: 'VND',
      exchangeRate: 1,
      lines: [
        computeSalesReturnLine({
          ...createEmptySalesReturnLine(),
          id: 'srt-sample-line',
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          quantity: 2,
          unitPrice: item.salePrice1,
          vatRate: item.vatRate ?? 0,
          inventoryAccount: item.inventoryAccount,
        }),
      ],
    },
  ];
}

/** Chứng từ hàng bán bị trả lại trong bộ nhớ. */
export const salesReturnStore = { returns: seed() };

export const salesReturnsUseCustomer = (id: string) => salesReturnStore.returns.some((r) => r.customerId === id);
export const salesReturnsUseItem = (id: string) =>
  salesReturnStore.returns.some((r) => r.lines.some((l) => l.itemId === id));
/** Số phiếu nhập của các chứng từ trả lại, dùng chung dãy NK với mua hàng và Kho. */
export const salesReturnReceiptNos = () => salesReturnStore.returns.map((r) => r.receiptNo).filter(Boolean);
/** Chứng từ bán đã có hàng trả lại thì không sửa, xóa được. */
export const salesLinesReturned = (lineIds: string[]) =>
  salesReturnStore.returns.some((r) => r.lines.some((l) => l.salesVoucherLineId && lineIds.includes(l.salesVoucherLineId)));
