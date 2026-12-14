/** Dữ liệu nền của các báo cáo Bán hàng và Đơn đặt hàng: từng dòng bán, trả lại đã gắn khách, mặt hàng, giá nhập. */
import {
  codesInGroup,
  salesNumberOf,
  salesReturnNumberOf,
  type AccountObject,
  type ID,
  type ISODate,
  type ItemRow,
  type ReportParams,
} from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { itemCategoriesDb } from './itemCategoriesDb';
import { itemsDb } from './itemsDb';
import { partnerGroupsDb } from './partnerGroupsDb';
import { groupBy, sum } from './reportColumns';
import { salesLineCost } from './salesCost';
import { salesReturnStore } from './salesReturnStore';
import { salesStore } from './salesStore';

export interface SaleLine {
  isReturn: boolean;
  docId: ID;
  docKind: 'salesVoucher' | 'salesReturn';
  lineId: ID;
  /** Dòng chứng từ bán gốc: chính nó, hoặc dòng mà hàng trả lại trỏ về. */
  sourceLineId: ID | null;
  salesOrderLineId: ID | null;
  postingDate: ISODate;
  voucherDate: ISODate;
  number: string;
  issueNo: string;
  invoiceDate: ISODate | null;
  invoiceNo: string;
  customerId: ID;
  salesPersonId: ID | null;
  description: string;
  itemId: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  specCode: string;
  warehouseCode: string;
  account: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  discount: number;
  vat: number;
  exportTax: number;
  /** Tiền giá nhập; null = chưa xuất kho nên chưa biết. */
  cost: number | null;
}

export interface ReportContext {
  params: ReportParams;
  customers: Map<ID, AccountObject>;
  employeeName: (id: ID | null) => string;
  items: Map<ID, ItemRow>;
  /** Khách, mặt hàng, nhân viên có qua bộ lọc của hộp tham số không. */
  passes: (row: { customerId: ID; salesPersonId: ID | null; itemId: ID }) => boolean;
  customerPasses: (customerId: ID) => boolean;
  itemPasses: (itemId: ID) => boolean;
  /** Mọi dòng bán và trả lại, chưa lọc. */
  lines: SaleLine[];
}

export async function loadSales(params: ReportParams): Promise<ReportContext> {
  const [objects, itemList, groups, categories] = await Promise.all([accountObjectsDb.list(), itemsDb.list(), partnerGroupsDb.list(), itemCategoriesDb.list()]);
  const customers = new Map(objects.filter((o) => o.isCustomer).map((o) => [o.id, o]));
  const employees = new Map(objects.filter((o) => o.isEmployee).map((o) => [o.id, o.name]));
  const items = new Map(itemList.map((i) => [i.id, i]));
  const isService = (itemId: ID) => items.get(itemId)?.type === 'service';
  const personOf = (person: ID | null, customerId: ID) => person ?? customers.get(customerId)?.salesPersonId ?? null;

  const lines: SaleLine[] = [];
  for (const v of salesStore.vouchers) {
    for (const l of v.lines) {
      lines.push({
        isReturn: false,
        docId: v.id,
        docKind: 'salesVoucher',
        lineId: l.id,
        sourceLineId: l.id,
        salesOrderLineId: l.salesOrderLineId,
        postingDate: v.postingDate,
        voucherDate: v.voucherDate,
        number: salesNumberOf(v),
        issueNo: v.isIssueStock ? v.issueNo : '',
        invoiceDate: v.invoiceDate,
        invoiceNo: v.invoiceNo,
        customerId: v.customerId,
        salesPersonId: personOf(v.salesPersonId, v.customerId),
        description: v.description,
        itemId: l.itemId,
        itemCode: l.itemCode,
        itemName: l.itemName,
        unit: l.unit,
        specCode: l.specCode,
        warehouseCode: l.warehouseCode,
        account: l.debitAccount,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        amount: l.amount,
        discount: l.discountAmount,
        vat: l.vatAmount,
        exportTax: l.exportTaxAmount,
        cost: salesLineCost(l, isService(l.itemId)),
      });
    }
  }
  for (const r of salesReturnStore.returns) {
    for (const l of r.lines) {
      lines.push({
        isReturn: true,
        docId: r.id,
        docKind: 'salesReturn',
        lineId: l.id,
        sourceLineId: l.salesVoucherLineId,
        salesOrderLineId: null,
        postingDate: r.postingDate,
        voucherDate: r.voucherDate,
        number: salesReturnNumberOf(r),
        issueNo: r.isStockIn ? r.receiptNo : '',
        invoiceDate: r.invoiceDate,
        invoiceNo: r.invoiceNo,
        customerId: r.customerId,
        salesPersonId: personOf(r.salesPersonId, r.customerId),
        description: r.description,
        itemId: l.itemId,
        itemCode: l.itemCode,
        itemName: l.itemName,
        unit: l.unit,
        specCode: l.specCode,
        warehouseCode: '',
        account: l.returnAccount || '5212',
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        amount: l.amount,
        discount: l.discountAmount,
        vat: l.vatAmount,
        exportTax: 0,
        // Hàng trả lại không nhập kho thì không lấy lại được giá nhập.
        cost: r.isStockIn ? l.costAmount : 0,
      });
    }
  }

  const pickedCustomers = new Set(params.partnerIds);
  const pickedItems = new Set(params.itemIds);
  const groupCodes = params.groupCode ? codesInGroup(groups, params.groupCode) : null;
  const categoryCodes = params.categoryCode ? codesInGroup(categories, params.categoryCode) : null;
  const customerPasses = (id: ID) =>
    (!pickedCustomers.size || pickedCustomers.has(id)) && (!groupCodes || !!customers.get(id)?.groupCodes.some((c) => groupCodes.has(c)));
  const itemPasses = (id: ID) => (!pickedItems.size || pickedItems.has(id)) && (!categoryCodes || !!items.get(id)?.categoryCodes.some((c) => categoryCodes.has(c)));

  return {
    params,
    customers,
    employeeName: (id) => (id ? (employees.get(id) ?? '') : ''),
    items,
    customerPasses,
    itemPasses,
    passes: (row) => customerPasses(row.customerId) && itemPasses(row.itemId) && (!params.employeeId || row.salesPersonId === params.employeeId),
    lines,
  };
}

export { groupBy, sum };

/** Dòng bán, trả lại trong kỳ qua bộ lọc; xếp theo ngày rồi số chứng từ. */
export const linesInPeriod = (ctx: ReportContext) =>
  ctx.lines
    .filter((l) => l.postingDate >= ctx.params.from && l.postingDate <= ctx.params.to && ctx.passes(l))
    .sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.number.localeCompare(b.number));

/** Hàng trả lại tính âm. */
export const signed = (l: SaleLine, value: number) => (l.isReturn ? -value : value);
/** Doanh thu chưa thuế, sau chiết khấu. */
export const netOf = (l: SaleLine) => signed(l, l.amount - l.discount);

/**
 * Doanh thu, giá nhập, lợi nhuận của một nhóm dòng. Lợi nhuận = giá bán − giá nhập `[XÁC NHẬN]` 10/12/2026,
 * chỉ trên dòng đã biết giá nhập; không dòng nào biết thì để trống.
 */
export function profitOf(lines: SaleLine[]) {
  const costed = lines.filter((l) => l.cost !== null);
  const costedNet = sum(costed, netOf);
  const cost = costed.length ? sum(costed, (l) => signed(l, l.cost ?? 0)) : null;
  const profit = cost === null ? null : costedNet - cost;
  return {
    net: sum(lines, netOf),
    cost,
    profit,
    costedNet,
    costedQuantity: sum(costed, (l) => signed(l, l.quantity)),
    /** % lợi nhuận trên doanh thu của phần đã biết giá nhập. */
    rate: profit !== null && costedNet > 0 ? Math.round((profit / costedNet) * 10000) / 100 : null,
  };
}

export const UNCOSTED_NOTE = 'Lợi nhuận = giá bán − giá nhập, chỉ tính trên dòng đã xuất kho (đã biết giá nhập).';
