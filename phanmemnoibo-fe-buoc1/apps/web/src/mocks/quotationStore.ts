import { computeQuotationLine, createEmptyQuotationLine, type Quotation } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, EMPLOYEES_SEED, ITEMS_SEED } from './catalogSeed';

const ITEM_CODES = ['GAO-ST25', 'DAU-AN-1L', 'NUOC-MAM-500', 'THIT-BA-CHI', 'SUA-TUOI-1L'];

/** Báo giá mẫu, ngày tính lùi từ hôm nay. Một số có hiệu lực đến, một số để trống. */
function seed(): Quotation[] {
  return Array.from({ length: 8 }, (_, n) => {
    const date = dayjs().subtract(n, 'day');
    const customer = CUSTOMERS_SEED[n % CUSTOMERS_SEED.length]!;
    const lines = [0, 1, 2].slice(0, 1 + (n % 3)).map((k) => {
      const item = ITEMS_SEED.find((i) => i.code === ITEM_CODES[(n + k) % ITEM_CODES.length])!;
      return computeQuotationLine({
        ...createEmptyQuotationLine(),
        id: `ql-${n}-${k}`,
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        quantity: 5 + k * 5,
        unitPrice: item.salePrice1,
        vatRate: item.vatRate ?? 0,
      });
    });
    return {
      id: `qt-${n}`,
      quoteNo: `BG${3007 - n}`,
      quoteDate: date.format(ISO_DATE),
      validUntil: n % 3 === 0 ? date.add(10, 'day').format(ISO_DATE) : null,
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.name,
      address: customer.address,
      taxCode: customer.taxCode,
      contactName: customer.contactName,
      note: n === 1 ? 'Giá chưa bao gồm vận chuyển' : '',
      salesPersonId: EMPLOYEES_SEED[n % EMPLOYEES_SEED.length]!.id,
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      lines,
    };
  });
}

/** Báo giá trong bộ nhớ. */
export const quotationStore = { quotes: seed() };
/** Lần lưu gần nhất của từng báo giá (0 = dữ liệu mẫu), để biết giá báo hay giá bán mới hơn. */
export const quoteSavedAt = new Map<string, number>();
