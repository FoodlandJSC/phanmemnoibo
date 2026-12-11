import { computeReturnLine, createEmptyReturnLine, type PurchaseReturn } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { ITEMS_SEED, SUPPLIERS_SEED } from './catalogSeed';

/** Một chứng từ mẫu không qua kho, để danh sách không trống và tồn mẫu không đổi. */
function seed(): PurchaseReturn[] {
  const date = dayjs().subtract(2, 'day').format(ISO_DATE);
  const supplier = SUPPLIERS_SEED[0]!;
  const item = ITEMS_SEED.find((i) => i.code === 'GAO-ST25')!;
  return [
    {
      id: 'pr-sample',
      settlement: 'offsetDebt',
      isStockOut: false,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: supplier.name,
      supplierAddress: supplier.address,
      supplierTaxCode: supplier.taxCode,
      buyerId: null,
      attached: '',
      referenceNote: '',
      postingDate: date,
      voucherDate: date,
      issueNo: '',
      receiver: '',
      issueReason: '',
      debitNo: 'MTL00001',
      description: 'Trả lại hàng không đạt chất lượng',
      cashNo: '',
      payer: '',
      cashReason: '',
      invoiceForm: '',
      invoiceSeries: '',
      invoiceNo: '0000101',
      invoiceDate: date,
      invoicePaymentMethod: 'TM/CK',
      bankAccount: '',
      printList: false,
      listNo: '',
      listDate: null,
      commonItemName: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      lines: [
        computeReturnLine({
          ...createEmptyReturnLine(),
          id: 'pr-sample-line',
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          debitAccount: '331',
          creditAccount: item.expenseAccount,
          quantity: 2,
          unitPrice: item.purchasePrice,
          vatRate: item.vatRate ?? 0,
        }),
      ],
    },
  ];
}

/** Chứng từ trả lại hàng mua trong bộ nhớ. */
export const purchaseReturnStore = { returns: seed() };

export const returnsUseSupplier = (id: string) => purchaseReturnStore.returns.some((r) => r.supplierId === id);
export const returnsUseItem = (id: string) => purchaseReturnStore.returns.some((r) => r.lines.some((l) => l.itemId === id));
