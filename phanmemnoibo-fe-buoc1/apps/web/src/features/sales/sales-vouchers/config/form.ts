import {
  isExportSale,
  type ItemRow,
  type SalesPaymentMethod,
  type SalesType,
  type SalesVoucher,
  type SalesVoucherInput,
  type SalesVoucherLine,
} from '@foodland/shared';
import type { Dayjs } from 'dayjs';
import dayjs from '@/shared/lib/dayjs';

type DateField = 'postingDate' | 'voucherDate' | 'issuePostingDate' | 'issueDate';
type OptionalDate = 'invoiceDate' | 'dueDate' | 'listDate' | 'contractDate';

export type SalesFormValues = Omit<SalesVoucherInput, 'lines' | DateField | OptionalDate | 'customerId'> &
  Record<DateField, Dayjs> &
  Record<OptionalDate, Dayjs | null> & { customerId?: string };

export const DESCRIPTIONS = {
  description: 'Bán hàng',
  payReason: 'Thu tiền bán hàng',
  issueReason: 'Xuất kho bán hàng',
} as const;

/** MISA tự nối số hóa đơn vào diễn giải. */
export const withInvoiceNo = (base: string, invoiceNo: string) =>
  invoiceNo ? `${base} theo hóa đơn ${invoiceNo}` : base;

export const paymentTextOf = (isPaid: boolean, method: SalesPaymentMethod) =>
  !isPaid ? 'TM/CK' : method === 'cash' ? 'Tiền mặt' : 'CK';

/** [GIẢ ĐỊNH] TK công nợ 131; thu tiền ngay: 1111 tiền mặt, 1121 chuyển khoản. */
export const debitAccountOf = (isPaid: boolean, method: SalesPaymentMethod) =>
  !isPaid ? '131' : method === 'cash' ? '1111' : '1121';

/**
 * [GIẢ ĐỊNH] TK Có theo loại: bán hàng lấy TK doanh thu của hàng; đại lý bán đúng giá là tiền phải trả bên
 * giao đại lý (331); ủy thác xuất khẩu là phải trả bên ủy thác (3388). Thuế xuất khẩu 3333.
 */
export function typeDefaults(type: SalesType, item: ItemRow): Partial<SalesVoucherLine> {
  const exporting = isExportSale(type);
  return {
    revenueAccount: type === 3 ? '331' : type === 4 ? '3388' : item.revenueAccount,
    vatRate: exporting ? 0 : (item.vatRate ?? 0),
    exportTaxRate: exporting ? item.exportTaxRate : 0,
    exportTaxAccount: exporting ? '3333' : '',
    ...(type === 1 ? {} : { isPromotion: false }),
  };
}

/** `record`: đang xem, sửa. `draft`: điền sẵn khi nhân bản (số và ngày lấy mới). */
export function initialValues(record?: SalesVoucher, draft?: SalesVoucher): Partial<SalesFormValues> {
  const source = record ?? draft;
  const day = (iso: string | undefined) => (iso ? dayjs(iso) : dayjs());
  const optional = (iso: string | null | undefined) => (iso ? dayjs(iso) : null);
  return {
    type: source?.type ?? 1,
    partnerId: source?.partnerId ?? null,
    partnerName: source?.partnerName ?? '',
    contractNo: source?.contractNo ?? '',
    contractDate: optional(source?.contractDate),
    receivingPlace: source?.receivingPlace ?? '',
    billOfLadingNo: source?.billOfLadingNo ?? '',
    containerNo: source?.containerNo ?? '',
    carrier: source?.carrier ?? '',
    isPaid: source?.isPaid ?? false,
    paymentMethod: source?.paymentMethod ?? 'cash',
    isIssueStock: source?.isIssueStock ?? true,
    withInvoice: source?.withInvoice ?? false,
    isInvoiced: record?.isInvoiced ?? false,
    voucherNo: record?.voucherNo ?? '',
    cashNo: record?.cashNo ?? '',
    issueNo: record?.issueNo ?? '',
    postingDate: day(record?.postingDate),
    voucherDate: day(record?.voucherDate),
    issuePostingDate: day(record?.issuePostingDate),
    issueDate: day(record?.issueDate),
    customerId: source?.customerId,
    customerCode: source?.customerCode ?? '',
    customerName: source?.customerName ?? '',
    taxCode: source?.taxCode ?? '',
    contactName: source?.contactName ?? '',
    address: source?.address ?? '',
    salesPersonId: source?.salesPersonId ?? null,
    description: source?.description ?? DESCRIPTIONS.description,
    referenceNote: record?.referenceNote ?? '',
    attached: source?.attached ?? '',
    payer: source?.payer ?? '',
    payReason: source?.payReason ?? DESCRIPTIONS.payReason,
    receiver: source?.receiver ?? '',
    issueReason: source?.issueReason ?? DESCRIPTIONS.issueReason,
    bankAccount: source?.bankAccount ?? '',
    buyerName: source?.buyerName ?? '',
    paymentText: source?.paymentText ?? 'TM/CK',
    invoiceForm: source?.invoiceForm ?? '',
    invoiceSeries: source?.invoiceSeries ?? '',
    invoiceNo: record?.invoiceNo ?? '',
    invoiceDate: record ? optional(record.invoiceDate) : dayjs(),
    paymentTerm: source?.paymentTerm ?? null,
    creditDays: source?.creditDays ?? null,
    dueDate: optional(record?.dueDate),
    currencyCode: source?.currencyCode ?? 'VND',
    exchangeRate: source?.exchangeRate ?? 1,
    printList: source?.printList ?? false,
    listNo: source?.listNo ?? '',
    listDate: optional(source?.listDate),
    commonItemName: source?.commonItemName ?? '',
    deliveryPlace: source?.deliveryPlace ?? '',
    otherTerms: source?.otherTerms ?? '',
  };
}
