/** Mô phỏng các truy vấn báo cáo Mua hàng → Báo cáo → Mua hàng của backend. */
import {
  codesInGroup,
  returnNumberOf,
  type ID,
  type ISODate,
  type PurchaseReportId,
  type ReportColumn,
  type ReportParams,
  type ReportResult,
  type ReportRow,
} from '@foodland/shared';
import { accountObjectsDb } from './source';
import { clone, delay } from './delay';
import { itemCategoriesDb } from './source';
import { itemsDb } from './source';
import { partnerGroupsDb } from './source';
import { purchaseReturnStore } from './source';
import { purchaseStore } from './source';
import { blank, col, date, groupBy, money, qty, SPEC_COLUMNS, sum } from './reportColumns';

/** Một dòng mua hoặc trả lại hàng mua. */
interface BuyLine {
  isReturn: boolean;
  isPaid: boolean;
  docId: ID;
  docKind: 'purchaseVoucher' | 'purchaseReturn';
  lineId: ID;
  postingDate: ISODate;
  voucherDate: ISODate;
  number: string;
  invoiceDate: ISODate | null;
  invoiceNo: string;
  supplierId: ID;
  supplierName: string;
  buyerId: ID | null;
  description: string;
  itemId: ID;
  itemCode: string;
  itemName: string;
  unit: string;
  specCode: string;
  warehouseCode: string;
  statCode: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  discount: number;
  vat: number;
  /** Phí vận chuyển chia cho dòng. */
  shipping: number;
  /** Phần phí vận chuyển trả cùng tiền hàng cho nhà cung cấp. */
  shippingPayable: number;
}

function allLines(): BuyLine[] {
  // Mã quy cách chỉ có trên dòng đơn mua.
  const specOfOrderLine = new Map(purchaseStore.orders.flatMap((o) => o.lines.map((l) => [l.id, l.specCode] as const)));
  const bought = purchaseStore.vouchers.flatMap((v) =>
    v.lines.map((l): BuyLine => ({
      isReturn: false,
      isPaid: v.isPaid,
      docId: v.id,
      docKind: 'purchaseVoucher',
      lineId: l.id,
      postingDate: v.postingDate,
      voucherDate: v.voucherDate,
      number: v.voucherNo,
      invoiceDate: v.invoiceNo ? v.invoiceDate : null,
      invoiceNo: v.invoiceNo,
      supplierId: v.supplierId,
      supplierName: v.supplierName,
      buyerId: v.buyerId,
      description: v.description,
      itemId: l.itemId,
      itemCode: l.itemCode,
      itemName: l.itemName,
      unit: l.unit,
      specCode: specOfOrderLine.get(l.purchaseOrderLineId ?? '') ?? '',
      warehouseCode: l.warehouseCode,
      statCode: l.statCode,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      amount: l.amount,
      discount: l.discountAmount,
      vat: l.vatAmount,
      shipping: (l.shippingAmount || 0) + (l.costAmount || 0),
      shippingPayable: v.shippingPayee === 'supplier' ? l.shippingAmount || 0 : 0,
    })),
  );
  const returned = purchaseReturnStore.returns.flatMap((r) =>
    r.lines.map((l): BuyLine => ({
      isReturn: true,
      isPaid: r.settlement === 'cash',
      docId: r.id,
      docKind: 'purchaseReturn',
      lineId: l.id,
      postingDate: r.postingDate,
      voucherDate: r.voucherDate,
      number: returnNumberOf(r),
      invoiceDate: r.invoiceDate,
      invoiceNo: r.invoiceNo,
      supplierId: r.supplierId,
      supplierName: r.supplierName,
      buyerId: r.buyerId,
      description: r.description,
      itemId: l.itemId,
      itemCode: l.itemCode,
      itemName: l.itemName,
      unit: l.unit,
      specCode: l.specCode,
      warehouseCode: l.warehouseCode,
      statCode: l.statCode,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      amount: l.amount,
      discount: 0,
      vat: l.vatAmount,
      shipping: 0,
      shippingPayable: 0,
    })),
  );
  return [...bought, ...returned];
}

/** Bộ lọc nhà cung cấp, mặt hàng, nhân viên mua của hộp tham số. */
async function filters(params: ReportParams) {
  const [objects, items, groups, categories] = await Promise.all([accountObjectsDb.list(), itemsDb.list(), partnerGroupsDb.list(), itemCategoriesDb.list()]);
  const suppliers = new Map(objects.map((o) => [o.id, o]));
  const byId = new Map(items.map((i) => [i.id, i]));
  const pickedSuppliers = new Set(params.partnerIds);
  const pickedItems = new Set(params.itemIds);
  const groupCodes = params.groupCode ? codesInGroup(groups, params.groupCode) : null;
  const categoryCodes = params.categoryCode ? codesInGroup(categories, params.categoryCode) : null;
  return {
    itemIdOfCode: new Map(items.map((i) => [i.code, i.id])),
    supplier: (id: ID) => (!pickedSuppliers.size || pickedSuppliers.has(id)) && (!groupCodes || !!suppliers.get(id)?.groupCodes.some((c) => groupCodes.has(c))),
    item: (id: ID) => (!pickedItems.size || pickedItems.has(id)) && (!categoryCodes || !!byId.get(id)?.categoryCodes.some((c) => categoryCodes.has(c))),
    buyer: (id: ID | null) => !params.employeeId || id === params.employeeId,
  };
}
type Filters = Awaited<ReturnType<typeof filters>>;

const linesInPeriod = (params: ReportParams, pass: Filters) =>
  allLines()
    .filter((l) => l.postingDate >= params.from && l.postingDate <= params.to && pass.supplier(l.supplierId) && pass.item(l.itemId) && pass.buyer(l.buyerId))
    .sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.number.localeCompare(b.number));

const table = (columns: ReportColumn[], rows: ReportRow[], note?: string): ReportResult => ({ kind: 'table', columns, groups: [{ id: 'all', rows }], note });
const docOf = (l: BuyLine) => ({ kind: l.docKind, id: l.docId });

const CODE = col('code', 'Mã hàng', { width: 120 });
const ITEM = col('itemName', 'Tên hàng', { width: 240 });
const UNIT = col('unit', 'ĐVT', { width: 60 });
const VOUCHER = col('voucherNo', 'Số chứng từ', { width: 100, link: true });
const SUPPLIER = col('supplierName', 'Tên nhà cung cấp', { width: 220 });

/** Tổng hợp mua hàng theo mặt hàng. Giá trị chưa gồm thuế GTGT, như MISA. */
function summary(lines: BuyLine[]): ReportResult {
  const rows = [...groupBy(lines, (l) => `${l.itemId}|${l.unit}`).values()]
    .map((own): ReportRow => {
      const first = own[0]!;
      const bought = own.filter((l) => !l.isReturn);
      const back = own.filter((l) => l.isReturn);
      const quantity = sum(bought, (l) => l.quantity);
      const value = sum(bought, (l) => l.amount);
      const discount = sum(bought, (l) => l.discount);
      const returned = sum(back, (l) => l.amount);
      return {
        id: `${first.itemId}|${first.unit}`,
        cells: {
          code: first.itemCode,
          itemName: first.itemName,
          unit: first.unit,
          quantity,
          value,
          price: quantity ? Math.round(value / quantity) : null,
          discount,
          returnQuantity: sum(back, (l) => l.quantity),
          returned,
          total: value - discount - returned,
        },
      };
    })
    .sort((a, b) => String(a.cells.code).localeCompare(String(b.cells.code)));
  return table(
    [
      { ...CODE, width: 100 },
      { ...ITEM, width: 200 },
      { ...UNIT, width: 55 },
      qty('quantity', 'Số lượng mua', { width: 80 }),
      money('value', 'Giá trị mua', { width: 115 }),
      money('price', 'Giá TB', { sum: false, width: 90 }),
      money('discount', 'Chiết khấu', { width: 90 }),
      qty('returnQuantity', 'Số lượng trả lại', { width: 80 }),
      money('returned', 'Giá trị trả lại', { width: 100 }),
      blank('allowance', 'Giá trị giảm giá', 90),
      money('total', 'Tổng giá trị mua', { width: 120 }),
    ],
    rows,
    'Giá trị chưa gồm thuế GTGT và phí vận chuyển. Tổng giá trị mua = giá trị mua − chiết khấu − giá trị trả lại.',
  );
}

function detail(lines: BuyLine[]): ReportResult {
  const rows = lines
    .filter((l) => !l.isReturn)
    .map((l): ReportRow => ({
      id: l.lineId,
      doc: docOf(l),
      cells: {
        postingDate: l.postingDate,
        voucherNo: l.number,
        supplierName: l.supplierName,
        warehouse: l.warehouseCode,
        code: l.itemCode,
        itemName: l.itemName,
        unit: l.unit,
        quantity: l.quantity,
        price: l.unitPrice,
        value: l.amount,
        discount: l.discount,
        vat: l.vat,
        statCode: l.statCode,
      },
    }));
  return table(
    [
      { ...date('postingDate', 'Ngày hạch toán'), width: 88 },
      { ...VOUCHER, width: 90 },
      { ...SUPPLIER, width: 145 },
      col('warehouse', 'Mã kho', { width: 60 }),
      { ...CODE, width: 110 },
      { ...ITEM, width: 145 },
      { ...UNIT, width: 50 },
      qty('quantity', 'Số lượng mua', { width: 76 }),
      money('price', 'Đơn giá', { sum: false, width: 80 }),
      money('value', 'Giá trị mua', { width: 105 }),
      money('discount', 'Chiết khấu', { width: 80 }),
      money('vat', 'Thuế GTGT', { width: 90 }),
      col('statCode', 'Mã thống kê', { width: 64 }),
    ],
    rows,
  );
}

function bySpec(lines: BuyLine[]): ReportResult {
  const rows = lines.map((l): ReportRow => ({
    id: l.lineId,
    doc: docOf(l),
    cells: {
      postingDate: l.postingDate,
      date: l.voucherDate,
      voucherNo: l.number,
      invoiceDate: l.invoiceDate,
      invoiceNo: l.invoiceNo,
      code: l.itemCode,
      itemName: l.itemName,
      unit: l.unit,
      specCode: l.specCode,
      quantity: l.isReturn ? 0 : l.quantity,
      price: l.unitPrice,
      shipping: l.shipping,
      value: l.isReturn ? 0 : l.amount,
      discount: l.discount,
      returnQuantity: l.isReturn ? l.quantity : 0,
      returned: l.isReturn ? l.amount : 0,
    },
  }));
  return table(
    [
      date('postingDate', 'Ngày hạch toán'),
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      date('invoiceDate', 'Ngày hóa đơn'),
      col('invoiceNo', 'Số hóa đơn', { width: 100 }),
      CODE,
      ITEM,
      UNIT,
      ...SPEC_COLUMNS,
      qty('quantity', 'Số lượng mua'),
      money('price', 'Đơn giá', { sum: false, width: 90 }),
      blank('customsFee', 'Phí trước hải quan', 90),
      money('shipping', 'Phí hàng về kho', { width: 100 }),
      money('value', 'Giá trị mua', { width: 120 }),
      money('discount', 'Chiết khấu', { width: 90 }),
      qty('returnQuantity', 'Số lượng trả lại'),
      money('returned', 'Giá trị trả lại', { width: 100 }),
      blank('allowance', 'Giá trị giảm giá', 90),
    ],
    rows,
  );
}

/** Mỗi chứng từ mua một dòng. */
function journal(lines: BuyLine[], unpaidOnly: boolean): ReportResult {
  const bought = lines.filter((l) => !l.isReturn && (!unpaidOnly || !l.isPaid));
  const rows = [...groupBy(bought, (l) => l.docId).values()].map((own): ReportRow => {
    const first = own[0]!;
    const goods = sum(own, (l) => l.amount - l.discount);
    const vat = sum(own, (l) => l.vat);
    const shipping = sum(own, (l) => l.shippingPayable);
    return {
      id: first.docId,
      doc: docOf(first),
      cells: { date: first.voucherDate, voucherNo: first.number, supplierName: first.supplierName, description: first.description, goods, vat, shipping, payable: goods + vat + shipping },
    };
  });
  return table(
    [
      date('date', 'Ngày chứng từ'),
      VOUCHER,
      { ...SUPPLIER, width: 235 },
      col('description', 'Diễn giải', { width: 235 }),
      money('goods', 'Tiền hàng sau chiết khấu', { width: 130 }),
      money('vat', 'Thuế GTGT', { width: 110 }),
      money('shipping', 'Phí vận chuyển trả NCC', { width: 120 }),
      money('payable', 'Phải trả người bán'),
    ],
    rows,
  );
}

/** Tình hình thực hiện đơn mua: số và giá trị đã nhận lấy từ chứng từ mua trỏ về dòng đơn. */
function orderProgress(params: ReportParams, pass: Filters): ReportResult {
  const received = groupBy(
    purchaseStore.vouchers.flatMap((v) => v.lines).filter((l) => l.purchaseOrderLineId),
    (l) => l.purchaseOrderLineId!,
  );
  const rows = purchaseStore.orders
    .filter((o) => o.orderDate >= params.from && o.orderDate <= params.to && o.manualStatus !== 'cancelled' && pass.supplier(o.supplierId) && pass.buyer(o.buyerId))
    .sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.orderNo.localeCompare(b.orderNo))
    .flatMap((order) =>
      order.lines
        .filter((l) => pass.item(pass.itemIdOfCode.get(l.itemCode) ?? ''))
        .map((line): ReportRow => {
          const own = received.get(line.id) ?? [];
          const before = line.receivedBefore ?? 0;
          const done = Math.round((before + sum(own, (l) => l.quantity)) * 1000) / 1000;
          const value = line.amount - line.discountAmount + line.vatAmount;
          // Phần nhận từ trước không có chứng từ: giá trị tính theo tỷ lệ số lượng trên dòng đơn.
          const beforeValue = line.quantity ? Math.round((value * Math.min(before, line.quantity)) / line.quantity) : 0;
          const doneValue = beforeValue + sum(own, (l) => l.amount - l.discountAmount + l.vatAmount);
          return {
            id: line.id,
            doc: { kind: 'purchaseOrder', id: order.id },
            cells: {
              orderDate: order.orderDate,
              orderNo: order.orderNo,
              deliveryDate: order.deliveryDate,
              supplierName: order.supplierName,
              itemName: line.itemName,
              unit: line.unit,
              quantity: line.quantity,
              received: done,
              left: Math.round((line.quantity - done) * 1000) / 1000,
              value,
              doneValue,
              leftValue: value - doneValue,
            },
          };
        }),
    );
  return table(
    [
      { ...date('orderDate', 'Ngày đơn hàng'), width: 90 },
      col('orderNo', 'Số đơn hàng', { width: 90, link: true }),
      { ...date('deliveryDate', 'Ngày giao hàng'), width: 90 },
      { ...SUPPLIER, width: 155 },
      { ...ITEM, width: 155 },
      { ...UNIT, width: 50 },
      qty('quantity', 'Số lượng đặt hàng', { width: 78 }),
      qty('received', 'Số lượng đã nhận', { width: 78 }),
      qty('left', 'Số lượng còn lại', { width: 78, parens: true }),
      money('value', 'Giá trị đặt hàng', { width: 105 }),
      money('doneValue', 'Giá trị đã thực hiện', { width: 105 }),
      money('leftValue', 'Giá trị chưa thực hiện', { width: 105, parens: true }),
    ],
    rows,
    'Giá trị gồm thuế GTGT, đã trừ chiết khấu, không gồm phí vận chuyển.',
  );
}

export const purchaseReportsDb = {
  async run(id: PurchaseReportId, params: ReportParams): Promise<ReportResult> {
    await delay();
    const pass = await filters(params);
    switch (id) {
      case 'purchaseSummary':
        return clone(summary(linesInPeriod(params, pass)));
      case 'purchaseDetail':
        return clone(detail(linesInPeriod(params, pass)));
      case 'purchaseSpec':
        return clone(bySpec(linesInPeriod(params, pass)));
      case 'purchaseJournal':
        return clone(journal(linesInPeriod(params, pass), params.unpaidOnly));
      case 'purchaseOrderProgress':
        return clone(orderProgress(params, pass));
    }
  },
};
