import {
  computeSalesLine,
  createEmptySalesLine,
  salesNumberOf,
  splitReferences,
  type SalesVoucher,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, ITEMS_SEED } from './catalogSeed';
import { inventoryDb, WAITING_SAMPLES } from './inventoryDb';

/** Chứng từ mẫu không "Kiêm phiếu xuất kho" vì tồn mẫu đã dựng sẵn riêng. */
function sample(n: number, isPaid: boolean, code: string, quantity: number): SalesVoucher {
  const date = dayjs().subtract(n, 'day').format(ISO_DATE);
  const item = ITEMS_SEED.find((i) => i.code === code)!;
  const customer = CUSTOMERS_SEED[n % CUSTOMERS_SEED.length]!;
  return {
    id: `sv-${n}`,
    type: 1,
    partnerId: null,
    partnerName: '',
    contractNo: '',
    contractDate: null,
    receivingPlace: '',
    billOfLadingNo: '',
    containerNo: '',
    carrier: '',
    isPaid,
    paymentMethod: 'cash',
    isIssueStock: false,
    withInvoice: false,
    isInvoiced: false,
    voucherNo: isPaid ? '' : `B0${62900 + n}`,
    cashNo: isPaid ? `PT0${3400 + n}` : '',
    postingDate: date,
    voucherDate: date,
    issueNo: '',
    issuePostingDate: date,
    issueDate: date,
    customerId: customer.id,
    customerCode: customer.code,
    customerName: customer.name,
    taxCode: customer.taxCode,
    contactName: '',
    address: customer.address,
    salesPersonId: customer.salesPersonId,
    description: 'Bán hàng',
    referenceNote: '',
    attached: '',
    payer: '',
    payReason: 'Thu tiền bán hàng',
    receiver: '',
    issueReason: 'Xuất kho bán hàng',
    bankAccount: '',
    buyerName: '',
    paymentText: 'TM/CK',
    invoiceForm: '',
    invoiceSeries: '',
    invoiceNo: '',
    invoiceDate: null,
    paymentTerm: null,
    creditDays: null,
    // Hạn nợ ngắn cho một phần chứng từ mẫu để có cả nợ quá hạn, chưa đến hạn và không có hạn.
    dueDate: isPaid || n % 3 === 0 ? null : dayjs().subtract(n, 'day').add(3, 'day').format(ISO_DATE),
    currencyCode: 'VND',
    exchangeRate: 1,
    printList: false,
    listNo: '',
    listDate: null,
    commonItemName: '',
    deliveryPlace: '',
    otherTerms: '',
    lines: [
      computeSalesLine({
        ...createEmptySalesLine(),
        id: `svl-${n}`,
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        warehouseCode: 'KHO01',
        debitAccount: isPaid ? '1111' : '131',
        revenueAccount: item.revenueAccount,
        inventoryAccount: item.inventoryAccount,
        quantity,
        unitPrice: item.salePrice1,
        vatRate: item.vatRate ?? 0,
      }),
    ],
  };
}

/** Chứng từ mẫu đã kiêm phiếu xuất nhưng hàng chưa về. */
function waitingSample(info: (typeof WAITING_SAMPLES)[number]): SalesVoucher {
  const base = sample(info.daysAgo, false, 'THIT-BA-CHI', info.quantity);
  const customer = CUSTOMERS_SEED.find((c) => c.id === info.customerId)!;
  return {
    ...base,
    id: info.voucherId,
    voucherNo: info.voucherNo,
    isIssueStock: true,
    issueNo: info.issueNo,
    customerId: customer.id,
    customerCode: customer.code,
    customerName: customer.name,
    taxCode: customer.taxCode,
    address: customer.address,
    salesPersonId: customer.salesPersonId,
    lines: base.lines.map((l) => ({ ...l, id: `svl-${info.voucherId}`, waiting: true })),
  };
}

/** Ba mặt hàng này có lô gắn riêng với chứng từ mua mẫu (đổi mã lô khi nạp) nên không lấy. */
const ADOPTED_CODES = ['GAO-ST25', 'NUOC-MAM-500', 'DAU-AN-1L'];

/** Chứng từ mẫu đã xuất kho đúng lô, để trang Giao nhận có đơn chờ giao, đang giao, đã giao. */
function issuedSamples(): SalesVoucher[] {
  const result: SalesVoucher[] = [];
  const items = ITEMS_SEED.filter((i) => !ADOPTED_CODES.includes(i.code));
  const daysAgo = [6, 4, 1, 2, 1, 0];
  for (const item of items) {
    if (result.length === daysAgo.length) break;
    const n = result.length;
    const lot = inventoryDb.lots().find((l) => l.itemId === item.id && inventoryDb.remainingOf(l) >= 3);
    if (!lot) continue;
    const wanted = dayjs().subtract(daysAgo[n]!, 'day').format(ISO_DATE);
    if (lot.receiptDate > wanted) continue;
    const base = sample(daysAgo[n]!, false, item.code, 2 + (n % 2));
    const customer = CUSTOMERS_SEED[n % 8]!;
    const voucher: SalesVoucher = {
      ...base,
      id: `sv-d${n + 1}`,
      voucherNo: `B06270${n + 1}`,
      isIssueStock: true,
      issueNo: `XK06480${n + 1}`,
      customerId: customer.id,
      customerCode: customer.code,
      customerName: customer.name,
      taxCode: customer.taxCode,
      address: customer.address,
      salesPersonId: customer.salesPersonId,
      lines: base.lines.map((line) =>
        computeSalesLine({
          ...line,
          id: `svl-d${n + 1}`,
          warehouseCode: lot.warehouseCode,
          lotId: lot.id,
          receiptNo: lot.receiptNo,
          unitCost: lot.unitCost,
          lotNo: lot.lotNo ?? '',
          expiryDate: lot.expiryDate,
        }),
      ),
    };
    inventoryDb.setIssues(
      voucher.id,
      voucher.lines.map((line) => ({
        itemId: line.itemId,
        docNo: voucher.issueNo,
        date: voucher.issuePostingDate,
        warehouseCode: line.warehouseCode,
        lotId: line.lotId,
        customerId: voucher.customerId,
        quantity: line.quantity,
        salePrice: line.unitPrice,
        salesOrderLineId: line.salesOrderLineId,
      })),
    );
    result.push(voucher);
  }
  return result;
}

/** Dữ liệu giả trong bộ nhớ: chứng từ bán. */
export const salesStore: { vouchers: SalesVoucher[] } = {
  vouchers: [sample(1, false, 'DAU-AN-1L', 12), sample(2, true, 'MUOI-500', 20), sample(3, false, 'GAO-ST25', 5), ...WAITING_SAMPLES.map(waitingSample), ...issuedSamples()],
};

export const salesUseObject = (id: string) =>
  salesStore.vouchers.some((v) => v.customerId === id || v.salesPersonId === id || v.partnerId === id);

export const salesUseItem = (itemCode: string) =>
  salesStore.vouchers.some((v) => v.lines.some((l) => l.itemCode === itemCode));

export function renameSalesItem(oldCode: string, newCode: string): void {
  salesStore.vouchers = salesStore.vouchers.map((v) => ({
    ...v,
    lines: v.lines.map((l) => (l.itemCode === oldCode ? { ...l, itemCode: newCode } : l)),
  }));
}

export const salesNumbers = () => salesStore.vouchers.map(salesNumberOf);

export const salesReferences = () => salesStore.vouchers.flatMap((v) => splitReferences(v.referenceNote));
