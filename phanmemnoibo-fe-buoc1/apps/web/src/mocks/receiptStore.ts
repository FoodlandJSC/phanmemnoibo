import {
  computeReceiptLine,
  createEmptyReceiptLine,
  RECEIPT_CREDIT_ACCOUNT,
  type StockReceipt,
  type StockReceiptType,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, EMPLOYEES_SEED, ITEMS_SEED } from './catalogSeed';
import { issueDocsUseItem, issueDocsUseObject, renameIssueItem } from './stockIssueStore';

/** Phiếu mẫu không sinh lô vì tồn mẫu đã dựng sẵn riêng. */
function sample(n: number, type: StockReceiptType, code: string, quantity: number, description: string): StockReceipt {
  const date = dayjs().subtract(n, 'day').format(ISO_DATE);
  const item = ITEMS_SEED.find((i) => i.code === code)!;
  const object = type === 'salesReturn' ? CUSTOMERS_SEED[0]! : type === 'production' ? EMPLOYEES_SEED[0]! : null;
  return {
    id: `sr-${n}`,
    type,
    receiptNo: `NK0${20900 + n}`,
    postingDate: date,
    voucherDate: date,
    objectId: object?.id ?? null,
    objectCode: object?.code ?? '',
    objectName: object?.name ?? '',
    deliverer: type === 'production' ? (object?.name ?? '') : '',
    description,
    salesPersonId: null,
    attached: '',
    referenceNote: '',
    productionOrderNo: '',
    salesReturnNo: '',
    priceMode: 'fromIssue',
    lines: [
      computeReceiptLine({
        ...createEmptyReceiptLine(),
        id: `srl-${n}`,
        itemId: item.id,
        itemCode: item.code,
        itemName: item.name,
        unit: item.unit,
        warehouseCode: 'KHO01',
        debitAccount: item.inventoryAccount,
        creditAccount: RECEIPT_CREDIT_ACCOUNT[type],
        quantity,
        unitPrice: item.purchasePrice,
      }),
    ],
  };
}

/** Dữ liệu giả trong bộ nhớ: phiếu nhập lập trực tiếp ở Kho. */
export const receiptStore: { receipts: StockReceipt[] } = {
  receipts: [
    sample(1, 'salesReturn', 'DAU-AN-1L', 3, 'Khách trả hàng (mẫu)'),
    sample(2, 'other', 'MUOI-500', 5, 'Nhập hàng thừa (mẫu)'),
    sample(3, 'production', 'GAO-ST25', 20, 'Nhập thành phẩm đóng gói (mẫu)'),
  ],
};

/** Đối tượng đã đứng tên trên phiếu nhập (đối tượng hoặc NV bán hàng). */
export const receiptsUseObject = (id: string) =>
  receiptStore.receipts.some((r) => r.objectId === id || r.salesPersonId === id) || issueDocsUseObject(id);

export const receiptsUseItem = (itemCode: string) =>
  receiptStore.receipts.some((r) => r.lines.some((l) => l.itemCode === itemCode)) || issueDocsUseItem(itemCode);

export function renameReceiptItem(oldCode: string, newCode: string): void {
  renameIssueItem(oldCode, newCode);
  receiptStore.receipts = receiptStore.receipts.map((r) => ({
    ...r,
    lines: r.lines.map((l) => (l.itemCode === oldCode ? { ...l, itemCode: newCode } : l)),
  }));
}
