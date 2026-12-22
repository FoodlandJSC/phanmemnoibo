/**
 * Chứng từ phát sinh: bán, mua, trả lại hàng, thu chi, ngân hàng, kho, kiểm kê và sổ cái.
 * Ghi thẳng vào bảng theo đúng hình dạng phần mềm ghi. Số tiền, số lượng kho và bút toán lấy nguyên của MISA,
 * không để phần mềm tính lại.
 */
import { sql, type Transaction } from 'kysely';
import type { Actor } from '@/common/auth-context';
import type { DB } from '@/db/schema';
import { defaultFund } from '@/modules/inventory/funds';
import { chunks, day, groupBy, money, note, num, rate, read, text, uniqueCodes, vatRate, type Row } from './source';

type Trx = Transaction<DB>;

/** Ghi chú (và số tiền) các bút toán cấn trừ đã tách làm hai, để bước đối chiếu trừ ra. */
export const SPLIT_NOTE = 'Cấn trừ công nợ giữa hai đối tượng tách qua TK 3388: số tiền';

export interface OrderLineRef {
  orderId: string;
  lineId: string;
}

export interface DocumentMaps {
  unitOf: Map<string, string>;
  itemOf: Map<string, string>;
  objectOf: Map<string, string>;
  warehouseOf: Map<string, { id: string; code: string }>;
  departmentOf: Map<string, string>;
  termOf: Map<string, string>;
  account: (no: unknown) => string;
  /** Mã tài khoản ngân hàng MISA -> fund_id. */
  fundOf: Map<string, string>;
  expenseOf: Map<string, string>;
  purchaseOrderIdOf: Map<string, string>;
  salesOrderIdOf: Map<string, string>;
  poLineOf: Map<string, OrderLineRef>;
  soLineOf: Map<string, OrderLineRef>;
}

/** Chứng từ của phần mềm ứng với một chứng từ MISA, để gắn bút toán. */
type DocRef = { type: string; id: string; no: string };

const d = (column: string) => `CONVERT(char(10), ${column}, 23)`;
const round4 = (n: number) => Math.round(n * 10000) / 10000;
/** Ngày chứng từ không được sau ngày hạch toán. */
const dates = (v: Row) => ({ postingDate: v.posted as string, docDate: (v.date && v.date < v.posted ? v.date : v.posted) as string });
const currency = (v: Row) => ({ currencyCode: text(v.currency, 3) || 'VND', exchangeRate: num(v.exchangeRate) > 0 ? num(v.exchangeRate) : 1 });
const sum = <T>(list: T[], of: (x: T) => number) => money(list.reduce((s, x) => s + of(x), 0));

async function insertIds<T>(trx: Trx, table: keyof DB, idColumn: string, rows: T[], size = 1000): Promise<string[]> {
  const ids: string[] = [];
  for (const part of chunks(rows, size)) {
    const result = await (trx.insertInto(table as never) as any).values(part).returning(idColumn).execute();
    for (const r of result) ids.push(r[idColumn] as string);
  }
  return ids;
}

async function insertAll(trx: Trx, table: keyof DB, rows: unknown[], size = 1000) {
  for (const part of chunks(rows, size)) await (trx.insertInto(table as never) as any).values(part).execute();
}

const SALES_EXTRA = { attached: '', partnerId: null, partnerName: '', payReason: '', receiver: '', issueReason: '', buyerName: '', paymentText: '', printList: false, listNo: '', listDate: null, commonItemName: '', deliveryPlace: '', otherTerms: '', contractNo: '', contractDate: null, receivingPlace: '', billOfLadingNo: '', containerNo: '', carrier: '' };
const SALES_LINE_EXTRA = { exportTaxBase: 0, exportTaxRate: 0, exportTaxAmount: 0, exportTaxAccount: '', costOffsetDocNo: '', statOffsetDocNo: '', loanNo: '', salesOrder: '' };

export async function importDocuments(trx: Trx, maps: DocumentMaps, actor: Actor, openingDate: string) {
  const { unitOf, itemOf, objectOf, warehouseOf, departmentOf, termOf, account, fundOf, expenseOf } = maps;
  const createdBy = actor.user.id;
  const posted = { isPosted: true, postedAt: new Date(), createdBy };

  const items = new Map(
    (await trx.selectFrom('item').select(['itemId', 'itemCode', 'itemName', 'mainUnit', 'inventoryAccount', 'cogsAccount']).execute()).map((i) => [i.itemId, i]),
  );
  const objects = new Map((await trx.selectFrom('accountObject').select(['accountObjectId', 'objectName', 'isCustomer', 'isVendor', 'isEmployee']).execute()).map((o) => [o.accountObjectId, o]));
  const object = (id: unknown) => (id ? (objectOf.get(id as string) ?? null) : null);
  const employee = (id: unknown) => {
    const found = object(id);
    return found && objects.get(found)?.isEmployee ? found : null;
  };
  const itemFor = (id: unknown) => items.get(itemOf.get(id as string) ?? '');
  const unitName = (unitId: unknown, fallback: string): string => (unitId ? unitOf.get(unitId as string) : undefined) || fallback;
  const department = (id: unknown) => (id && departmentOf.get(id as string)) || null;
  /** Đối tượng có chứng từ bán (mua) thì phải là khách hàng (nhà cung cấp) mới mở, sửa được trong phần mềm. */
  const orderLineKeys = async (table: 'purchaseOrderLine' | 'salesOrderLine') =>
    new Map<string, string>((await trx.selectFrom(table).select(['lineId', 'itemId', 'unit']).execute()).map((l) => [String(l.lineId), `${String(l.itemId)}|${String(l.unit)}`]));
  const poKey = await orderLineKeys('purchaseOrderLine');
  const soKey = await orderLineKeys('salesOrderLine');
  /** MISA cho chọn dòng đơn khác mặt hàng hoặc đơn vị tính; nối vào thì số đã nhận, đã giao cộng sai. */
  const linkOrder = (found: OrderLineRef | undefined, keys: Map<string, string>, itemId: string, unit: string) => {
    if (!found) return undefined;
    if (keys.get(found.lineId) === `${itemId}|${unit}`) return found;
    note('Dòng chứng từ trỏ tới dòng đơn khác mặt hàng hoặc đơn vị (không nối)');
    return undefined;
  };
  const flagParty = async (ids: Iterable<string | null>, flag: 'isCustomer' | 'isVendor') => {
    const missing = [...new Set(ids)].filter((id): id is string => !!id && !objects.get(id)?.[flag]);
    if (!missing.length) return;
    note(flag === 'isCustomer' ? 'Đối tượng có chứng từ bán nhưng chưa đánh dấu khách hàng (đã đánh dấu)' : 'Đối tượng có chứng từ mua nhưng chưa đánh dấu NCC (đã đánh dấu)', missing.length);
    for (const part of chunks(missing)) await trx.updateTable('accountObject').set({ [flag]: true }).where('accountObjectId', 'in', part).execute();
  };

  const docRef = new Map<string, DocRef>();
  const lineRef = new Map<string, string>();

  /* ============================== Chứng từ bán hàng ============================== */
  console.log('Ghi chứng từ bán hàng...');
  const references = new Map<string, string[]>();
  for (const r of read(`SELECT RefID1 id, RefNoFinance2 no FROM VoucherReference WHERE RefNoFinance2 IS NOT NULL ORDER BY RefNoFinance2`)) {
    const list = references.get(r.id);
    if (list) list.push(text(r.no, 50));
    else references.set(r.id, [text(r.no, 50)]);
  }

  // Hóa đơn bán ra.
  const salesInvoiceOf = new Map<string, { id: string; no: string }>();
  {
    const links = read(`SELECT SAInvoiceRefID invoiceId, VoucherRefID voucherId FROM SAInvoiceReference`);
    const invoices = read(`SELECT RefID id, InvNo no, ${d('InvDate')} date, InvSeries series, InvTemplateNo form, AccountObjectID objectId, AccountObjectName name, AccountObjectTaxCode taxCode, AccountObjectAddress address, PaymentMethod method,
      CurrencyID currency, TotalSaleAmount total, TotalDiscountAmount discount, TotalVATAmount vat FROM SAInvoice`);
    // Phần mềm không cho trùng (mẫu số, ký hiệu, số): hóa đơn trùng dùng chung một bản ghi.
    const keyOf = (v: Row) => (v.no ? `${text(v.form, 20)}|${text(v.series, 20)}|${text(v.no, 20)}` : `id:${v.id}`);
    const distinct = [...groupBy(invoices, keyOf).values()].map((group) => group[0]!);
    const rows = distinct.map((v) => ({
      direction: 'S', invoiceForm: text(v.form, 20) || null, invoiceSeries: text(v.series, 20) || null, invoiceNo: text(v.no, 20) || null, invoiceDate: day(v.date),
      accountObjectId: object(v.objectId), partyName: text(v.name) || null, taxCode: text(v.taxCode, 20) || null, address: text(v.address, 500) || null, paymentMethodText: text(v.method, 50) || null, status: 1,
      totalAmount: money(num(v.total)), totalDiscount: money(num(v.discount)), totalVat: money(num(v.vat)), totalPayment: money(num(v.total) - num(v.discount) + num(v.vat)), createdBy,
    }));
    const ids = await insertIds(trx, 'invoice', 'invoiceId', rows);
    const byKey = new Map(distinct.map((v, i) => [keyOf(v), { id: ids[i]!, no: rows[i]!.invoiceNo ?? '' }]));
    const byMisa = new Map(invoices.map((v) => [v.id as string, byKey.get(keyOf(v))!]));
    for (const l of links) {
      const invoice = byMisa.get(l.invoiceId);
      if (invoice) salesInvoiceOf.set(l.voucherId, invoice);
    }
  }

  const salesVouchers = read(`SELECT RefID id, RefNoFinance no, ${d('RefDate')} date, ${d('PostedDate')} posted, AccountObjectID objectId, AccountObjectName name, AccountObjectAddress address, AccountObjectTaxCode taxCode,
    EmployeeID employeeId, JournalMemo memo, PaymentTermID termId, DueDay dueDay, ${d('DueDate')} dueDate, CurrencyID currency, ExchangeRate exchangeRate, Payer payer,
    TotalSaleAmountOC totalOc, TotalSaleAmount total, TotalDiscountAmountOC discountOc, TotalDiscountAmount discount, TotalVATAmountOC vatOc, TotalVATAmount vat, IsPostedFinance isPosted FROM SAVoucher ORDER BY PostedDate, RefNoFinance`);
  const salesDetails = read(`SELECT RefDetailID id, RefID refId, InventoryItemID itemId, Description description, UnitID unitId, Quantity quantity, UnitPrice unitPrice, UnitPriceAfterTax priceAfterTax, AmountOC amountOc, Amount amount,
    DiscountRate discountRate, DiscountAmountOC discountAmountOc, DiscountAmount discountAmount, VATRate vatRate, VATAmountOC vatAmountOc, VATAmount vatAmount, DebitAccount debit, CreditAccount credit, DiscountAccount discountAccount,
    VATAccount vatAccount, VATDescription vatDescription, OrganizationUnitID departmentId, StockID stockId, IsPromotion promotion, SAOrderRefDetailID orderLineId FROM SAVoucherDetail ORDER BY RefID, SortOrder`);
  const salesLinesOf = groupBy(salesDetails, (l) => l.refId as string);
  const salesNo = uniqueCodes();
  const salesRows = salesVouchers.map((v) => {
    const invoice = salesInvoiceOf.get(v.id);
    const voucherNo = salesNo(text(v.no, 45) || 'BH');
    const { postingDate, docDate } = dates(v);
    return {
      businessType: 1, paymentStatus: 'UNPAID', isIssueStock: false, isWithInvoice: !!invoice, isInvoiced: !!invoice, invoiceId: invoice?.id ?? null,
      accountObjectId: object(v.objectId), customerName: text(v.name) || null, taxCode: text(v.taxCode, 20) || null, address: text(v.address, 500) || null, employeeId: employee(v.employeeId),
      paymentTerm: (v.termId && termOf.get(v.termId)) || null, dueDays: num(v.dueDay) > 0 ? Math.round(num(v.dueDay)) : null, dueDate: day(v.dueDate), ...currency(v),
      totalAmountOc: money(num(v.totalOc)), totalAmount: money(num(v.total)), totalDiscountOc: money(num(v.discountOc)), totalDiscount: money(num(v.discount)), totalVatOc: money(num(v.vatOc)), totalVat: money(num(v.vat)),
      totalPaymentOc: money(num(v.totalOc) - num(v.discountOc) + num(v.vatOc)), totalPayment: money(num(v.total) - num(v.discount) + num(v.vat)),
      docType: 'DEBIT', docNo: voucherNo, postingDate, docDate, personName: text(v.payer) || null, description: text(v.memo, 500) || null, referenceNote: (references.get(v.id) ?? []).join(', ').slice(0, 500) || null, voucherNo,
      extra: JSON.stringify({ postingDate, voucherDate: docDate, ...SALES_EXTRA, ...(invoice ? {} : { invoiceForm: '', invoiceSeries: '', invoiceNo: '', invoiceDate: null, bankAccount: '' }) }),
      ...posted,
      // MISA chưa ghi sổ thì giữ nguyên chưa ghi sổ (không tính công nợ, doanh thu).
      ...(v.isPosted === false ? { isPosted: false, postedAt: null } : {}),
    };
  });
  await flagParty(salesRows.map((r) => r.accountObjectId), 'isCustomer');
  const salesIds = await insertIds(trx, 'salesVoucher', 'salesVoucherId', salesRows);
  const salesOf = new Map(salesVouchers.map((v, i) => [v.id as string, { id: salesIds[i]!, row: salesRows[i]!, employeeId: salesRows[i]!.employeeId }]));
  salesVouchers.forEach((v, i) => docRef.set(v.id, { type: 'SALES_VOUCHER', id: salesIds[i]!, no: salesRows[i]!.voucherNo }));

  const salesLineRows: Row[] = [];
  const salesLineMisa: Row[] = [];
  for (const v of salesVouchers) {
    let sort = 0;
    for (const l of salesLinesOf.get(v.id) ?? []) {
      const item = itemFor(l.itemId);
      if (!item) {
        note('Dòng bán không có hàng (bỏ)');
        continue;
      }
      const unit = unitName(l.unitId, item.mainUnit);
      const order = linkOrder(maps.soLineOf.get(l.orderLineId), soKey, item.itemId, unit);
      salesLineRows.push({
        salesVoucherId: salesOf.get(v.id)!.id, sortOrder: ++sort, itemId: item.itemId, itemName: text(l.description, 500) || item.itemName, warehouseId: (l.stockId && warehouseOf.get(l.stockId)?.id) || null,
        isPromotion: !!l.promotion, unit, quantity: Math.max(num(l.quantity), 0), unitPriceAfterTaxOc: num(l.priceAfterTax), unitPriceOc: num(l.unitPrice),
        amountOc: money(num(l.amountOc)), amount: money(num(l.amount)), discountRate: rate(l.discountRate), discountAmountOc: money(num(l.discountAmountOc)), discountAmount: money(num(l.discountAmount)),
        debitAccount: account(l.debit) || null, revenueAccount: account(l.credit) || null, discountAccount: account(l.discountAccount) || null, vatDescription: text(l.vatDescription, 500) || null,
        vatRate: vatRate(l.vatRate) ?? 0, vatAmountOc: money(num(l.vatAmountOc)), vatAmount: money(num(l.vatAmount)), vatAccount: account(l.vatAccount) || null, department: department(l.departmentId),
        salesOrderId: order?.orderId ?? null, salesOrderLineId: order?.lineId ?? null,
        // Giá tính thuế xuất khẩu phần mềm luôn lưu bằng tiền hàng trừ chiết khấu; để 0 thì dòng tách nhiều lô ra số âm.
        extra: JSON.stringify({ ...SALES_LINE_EXTRA, exportTaxBase: money(num(l.amount) - num(l.discountAmount)) }),
      });
      salesLineMisa.push(l);
    }
  }
  const salesLineIds = await insertIds(trx, 'salesVoucherLine', 'lineId', salesLineRows);
  const salesLine = new Map<string, { id: string; unitPrice: number; amount: number; department: string | null }>();
  salesLineMisa.forEach((l, i) => {
    lineRef.set(l.id, salesLineIds[i]!);
    salesLine.set(l.id, { id: salesLineIds[i]!, unitPrice: num(l.unitPrice), amount: money(num(l.amount)), department: salesLineRows[i]!.department });
  });

  /* ============================== Chứng từ mua hàng ============================== */
  console.log('Ghi chứng từ mua hàng...');
  const purchaseVouchers = read(`SELECT RefID id, RefType type, RefNoFinance no, ${d('RefDate')} date, ${d('PostedDate')} posted, AccountObjectID objectId, AccountObjectName name, AccountObjectAddress address, EmployeeID employeeId, JournalMemo memo,
    PaymentTermID termId, DueTime dueDay, ${d('DueDate')} dueDate, CurrencyID currency, ExchangeRate exchangeRate, PUInvoiceRefID invoiceId, IncludeInvoice includeInvoice FROM PUVoucher ORDER BY PostedDate, RefNoFinance`);
  const purchaseDetails = read(`SELECT RefDetailID id, RefID refId, InventoryItemID itemId, Description description, StockID stockId, DebitAccount debit, CreditAccount credit, UnitID unitId, Quantity quantity, UnitPrice unitPrice, AmountOC amountOc, Amount amount,
    DiscountRate discountRate, DiscountAmountOC discountAmountOc, DiscountAmount discountAmount, VATRate vatRate, VATAmountOC vatAmountOc, VATAmount vatAmount, VATAccount vatAccount, VATDescription vatDescription, InwardAmount inward,
    FreightAmount freight, PUOrderRefDetailID orderLineId, ExpenseItemID expenseId, OrganizationUnitID departmentId FROM PUVoucherDetail ORDER BY RefID, SortOrder`);
  const purchaseLinesOf = groupBy(purchaseDetails, (l) => l.refId as string);
  const puInvoices = new Map(read(`SELECT RefID id, InvNo no, ${d('InvDate')} date, InvSeries series, InvTemplateNo form, AccountObjectID objectId, AccountObjectName name, AccountObjectTaxCode taxCode, AccountObjectAddress address FROM PUInvoice`).map((v) => [v.id as string, v]));
  if (purchaseVouchers.some((v) => ![302, 352].includes(num(v.type)))) note('Chứng từ mua thanh toán ngay: đang nạp như chưa thanh toán, công nợ cần kiểm tra lại');

  // Hóa đơn mua vào: phần mềm không cho trùng (mã số thuế, ký hiệu, số), MISA cho phép.
  const invoiceKeys = new Map<string, string>();
  const invoiceSupplier = new Map<string, string>();
  const invoiceIdOfMisa = new Map<string, string>();
  const newInvoices: Row[] = [];
  const invoiceKeyOrder: string[] = [];
  const purchaseInvoiceKey = new Map<string, string>();
  for (const v of purchaseVouchers) {
    const invoice = v.invoiceId ? puInvoices.get(v.invoiceId) : undefined;
    if (!invoice?.no || !invoice.date) continue;
    // MISA hay ghi "0000" khi không nhập số hóa đơn: không lập hóa đơn từ số giữ chỗ.
    if (/^0+$/.test(text(invoice.no))) {
      note('Chứng từ mua có số hóa đơn giữ chỗ 0000 (không lập hóa đơn)');
      continue;
    }
    const taxCode = text(invoice.taxCode, 20);
    const key = `${taxCode}|${text(invoice.series, 20)}|${text(invoice.no, 20)}`;
    if (invoiceKeys.has(key)) {
      if (invoiceSupplier.get(key) !== v.objectId) note('Hóa đơn mua trùng số của nhà cung cấp khác (không lập hóa đơn)');
      else {
        note('Nhiều chứng từ mua chung một hóa đơn');
        purchaseInvoiceKey.set(v.id, key);
      }
      continue;
    }
    purchaseInvoiceKey.set(v.id, key);
    invoiceSupplier.set(key, v.objectId);
    invoiceKeys.set(key, '');
    invoiceKeyOrder.push(key);
    const lines = purchaseLinesOf.get(v.id) ?? [];
    const goods = sum(lines, (l) => num(l.amount));
    const discount = sum(lines, (l) => num(l.discountAmount));
    const vat = sum(lines, (l) => num(l.vatAmount));
    newInvoices.push({
      direction: 'P', invoiceForm: text(invoice.form, 20) || null, invoiceSeries: text(invoice.series, 20) || null, invoiceNo: text(invoice.no, 20), invoiceDate: invoice.date, accountObjectId: object(invoice.objectId),
      partyName: text(invoice.name) || null, taxCode: taxCode || null, address: text(invoice.address, 500) || null, totalAmount: goods, totalDiscount: discount, totalVat: vat, totalPayment: money(goods - discount + vat), createdBy,
    });
  }
  const newInvoiceIds = await insertIds(trx, 'invoice', 'invoiceId', newInvoices);
  invoiceKeyOrder.forEach((key, i) => invoiceKeys.set(key, newInvoiceIds[i]!));
  for (const [voucher, key] of purchaseInvoiceKey) invoiceIdOfMisa.set(voucher, invoiceKeys.get(key)!);

  const purchaseNo = uniqueCodes();
  const purchaseRows = purchaseVouchers.map((v) => {
    const lines = purchaseLinesOf.get(v.id) ?? [];
    const goods = sum(lines, (l) => num(l.amount));
    const goodsOc = sum(lines, (l) => num(l.amountOc));
    const discount = sum(lines, (l) => num(l.discountAmount));
    const vat = sum(lines, (l) => num(l.vatAmount));
    const freight = sum(lines, (l) => num(l.freight));
    const invoiceId = invoiceIdOfMisa.get(v.id) ?? null;
    const invoice = v.invoiceId ? puInvoices.get(v.invoiceId) : undefined;
    const { postingDate, docDate } = dates(v);
    const voucherNo = purchaseNo(text(v.no, 45) || 'NK');
    return {
      businessType: lines.some((l) => l.stockId) ? 1 : 2, paymentStatus: 'UNPAID', invoiceReceiptType: invoiceId ? 1 : v.includeInvoice ? 2 : 3, purchaseInvoiceId: invoiceId,
      accountObjectId: object(v.objectId), vendorName: text(v.name) || null, taxCode: text(invoice?.taxCode, 20) || null, address: text(v.address, 500) || null, employeeId: employee(v.employeeId),
      paymentTerm: (v.termId && termOf.get(v.termId)) || null, dueDays: num(v.dueDay) > 0 ? Math.round(num(v.dueDay)) : null, dueDate: day(v.dueDate), ...currency(v),
      totalAmountOc: goodsOc, totalAmount: goods, totalDiscountOc: sum(lines, (l) => num(l.discountAmountOc)), totalDiscount: discount, totalVatOc: sum(lines, (l) => num(l.vatAmountOc)), totalVat: vat,
      totalPaymentOc: money(goodsOc - sum(lines, (l) => num(l.discountAmountOc)) + sum(lines, (l) => num(l.vatAmountOc))), totalPayment: money(goods - discount + vat),
      totalValue: sum(lines, (l) => num(l.inward) || num(l.amount) - num(l.discountAmount)), description: text(v.memo, 500) || null, voucherNo, voucherPostingDate: postingDate, voucherDate: docDate,
      shippingFee: freight, extra: JSON.stringify({ attached: '', payReason: '', ...(invoiceId ? {} : { invoiceForm: text(invoice?.form, 20), invoiceSeries: text(invoice?.series, 20), invoiceNo: text(invoice?.no, 20), invoiceDate: invoice?.date ?? null }) }),
      ...posted,
    };
  });
  await flagParty(purchaseRows.map((r) => r.accountObjectId), 'isVendor');
  const purchaseIds = await insertIds(trx, 'purchaseVoucher', 'purchaseVoucherId', purchaseRows);
  const purchaseOf = new Map(purchaseVouchers.map((v, i) => [v.id as string, { id: purchaseIds[i]!, row: purchaseRows[i]! }]));
  purchaseVouchers.forEach((v, i) => docRef.set(v.id, { type: 'PURCHASE_VOUCHER', id: purchaseIds[i]!, no: purchaseRows[i]!.voucherNo }));

  const purchaseLineRows: Row[] = [];
  const purchaseLineMisa: Row[] = [];
  for (const v of purchaseVouchers) {
    let sort = 0;
    for (const l of purchaseLinesOf.get(v.id) ?? []) {
      const item = itemFor(l.itemId);
      if (!item) {
        note('Dòng mua không có hàng (bỏ)');
        continue;
      }
      const unit = unitName(l.unitId, item.mainUnit);
      const order = linkOrder(maps.poLineOf.get(l.orderLineId), poKey, item.itemId, unit);
      purchaseLineRows.push({
        purchaseVoucherId: purchaseOf.get(v.id)!.id, sortOrder: ++sort, itemId: item.itemId, itemName: text(l.description, 500) || item.itemName, debitAccount: account(l.debit) || '1561', creditAccount: account(l.credit) || '331',
        unit, quantity: Math.max(num(l.quantity), 0), unitPriceOc: num(l.unitPrice), amountOc: money(num(l.amountOc)), amount: money(num(l.amount)),
        discountRate: rate(l.discountRate), discountAmountOc: money(num(l.discountAmountOc)), discountAmount: money(num(l.discountAmount)), shippingAmount: money(num(l.freight)),
        valueAmount: money(num(l.inward) || num(l.amount) - num(l.discountAmount)), vatDescription: text(l.vatDescription, 500) || null, vatRate: vatRate(l.vatRate) ?? 0, vatAmountOc: money(num(l.vatAmountOc)), vatAmount: money(num(l.vatAmount)),
        vatAccount: account(l.vatAccount) || null, expenseItem: (l.expenseId && expenseOf.get(l.expenseId)) || null, department: department(l.departmentId),
        purchaseOrderId: order?.orderId ?? null, purchaseOrderLineId: order?.lineId ?? null, extra: JSON.stringify({ purchaseGroup: '', salesOrder: '' }),
      });
      purchaseLineMisa.push(l);
    }
  }
  const purchaseLineIds = await insertIds(trx, 'purchaseVoucherLine', 'lineId', purchaseLineRows);
  const purchaseLine = new Map<string, { id: string; vat: number; quantity: number }>();
  purchaseLineMisa.forEach((l, i) => {
    lineRef.set(l.id, purchaseLineIds[i]!);
    purchaseLine.set(l.id, { id: purchaseLineIds[i]!, vat: money(num(l.vatAmount)), quantity: num(l.quantity) });
  });

  // Số MISA "đã nhận / đã giao" đã gồm các chứng từ vừa nạp; chứng từ nối với dòng đơn thì phần mềm tự cộng, nên trừ ra.
  await sql`UPDATE purchase_order_line l SET received_before = GREATEST(l.received_before - s.q, 0)
    FROM (SELECT purchase_order_line_id AS id, SUM(quantity) AS q FROM purchase_voucher_line WHERE purchase_order_line_id IS NOT NULL GROUP BY 1) s WHERE s.id = l.line_id`.execute(trx.withoutPlugins());
  await sql`UPDATE sales_order_line l SET delivered_before = GREATEST(l.delivered_before - s.q, 0)
    FROM (SELECT sales_order_line_id AS id, SUM(quantity) AS q FROM sales_voucher_line WHERE sales_order_line_id IS NOT NULL GROUP BY 1) s WHERE s.id = l.line_id`.execute(trx.withoutPlugins());
  await sql`UPDATE sales_order o SET invoiced_before = GREATEST(o.invoiced_before - s.a, 0)
    FROM (SELECT l.sales_order_id AS id, SUM(l.amount_oc - l.discount_amount_oc + l.vat_amount_oc) AS a FROM sales_voucher_line l JOIN sales_voucher v ON v.sales_voucher_id = l.sales_voucher_id
          WHERE l.sales_order_id IS NOT NULL AND (v.is_with_invoice OR v.is_invoiced) GROUP BY 1) s WHERE s.id = o.sales_order_id`.execute(trx.withoutPlugins());

  /* ============================== Hàng bán bị trả lại ============================== */
  console.log('Ghi chứng từ trả lại...');
  const salesReturns = read(`SELECT RefID id, RefNoFinance no, ${d('RefDate')} date, ${d('PostedDate')} posted, AccountObjectID objectId, AccountObjectName name, AccountObjectAddress address, EmployeeID employeeId, JournalMemo memo,
    CurrencyID currency, ExchangeRate exchangeRate, PUInvoiceRefID invoiceId FROM SAReturn ORDER BY PostedDate, RefNoFinance`);
  const salesReturnDetails = read(`SELECT RefDetailID id, RefID refId, InventoryItemID itemId, Description description, DebitAccount debit, CreditAccount credit, UnitID unitId, Quantity quantity, UnitPrice unitPrice, AmountOC amountOc, Amount amount,
    DiscountRate discountRate, DiscountAmountOC discountAmountOc, DiscountAmount discountAmount, DiscountAccount discountAccount, VATRate vatRate, VATAmountOC vatAmountOc, VATAmount vatAmount, VATAccount vatAccount, SAVoucherRefDetailID sourceId FROM SAReturnDetail ORDER BY RefID, SortOrder`);
  const salesReturnLinesOf = groupBy(salesReturnDetails, (l) => l.refId as string);
  const sretNo = uniqueCodes();
  const salesReturnRows = salesReturns.map((v) => {
    const lines = salesReturnLinesOf.get(v.id) ?? [];
    const goods = sum(lines, (l) => num(l.amount));
    const discount = sum(lines, (l) => num(l.discountAmount));
    const vat = sum(lines, (l) => num(l.vatAmount));
    const goodsOc = sum(lines, (l) => num(l.amountOc));
    const discountOc = sum(lines, (l) => num(l.discountAmountOc));
    const vatOc = sum(lines, (l) => num(l.vatAmountOc));
    const invoice = v.invoiceId ? puInvoices.get(v.invoiceId) : undefined;
    const { postingDate, docDate } = dates(v);
    return {
      businessType: 1, settlementMethod: 'OFFSET_DEBT', accountObjectId: object(v.objectId), customerName: text(v.name) || null, address: text(v.address, 500) || null, employeeId: employee(v.employeeId), ...currency(v),
      totalAmountOc: goodsOc, totalAmount: goods, totalDiscountOc: discountOc, totalDiscount: discount, totalVatOc: vatOc, totalVat: vat, totalPaymentOc: money(goodsOc - discountOc + vatOc), totalPayment: money(goods - discount + vat),
      docType: 'SALES_RETURN_DEBIT', docNo: sretNo(text(v.no, 45) || 'TL'), postingDate, docDate, description: text(v.memo, 500) || null,
      extra: JSON.stringify({ attached: '', partnerName: '', deliverer: '', invoiceForm: text(invoice?.form, 20), invoiceSeries: text(invoice?.series, 20), invoiceNo: text(invoice?.no, 20), invoiceDate: invoice?.date ?? null }),
      ...posted,
    };
  });
  await flagParty(salesReturnRows.map((r) => r.accountObjectId), 'isCustomer');
  const salesReturnIds = await insertIds(trx, 'salesReturn', 'salesReturnId', salesReturnRows);
  const salesReturnOf = new Map(salesReturns.map((v, i) => [v.id as string, { id: salesReturnIds[i]!, row: salesReturnRows[i]! }]));
  salesReturns.forEach((v, i) => docRef.set(v.id, { type: 'SALES_RETURN', id: salesReturnIds[i]!, no: salesReturnRows[i]!.docNo }));
  const salesVoucherNoOfLine = new Map<string, string>();
  for (const v of salesVouchers) for (const l of salesLinesOf.get(v.id) ?? []) salesVoucherNoOfLine.set(l.id, salesOf.get(v.id)!.row.voucherNo);
  const salesReturnLineRows: Row[] = [];
  const salesReturnLineMisa: Row[] = [];
  for (const v of salesReturns) {
    let sort = 0;
    for (const l of salesReturnLinesOf.get(v.id) ?? []) {
      const item = itemFor(l.itemId);
      if (!item || !(num(l.quantity) > 0)) {
        note('Dòng hàng bán trả lại không có hàng hoặc số lượng 0 (bỏ)');
        continue;
      }
      salesReturnLineRows.push({
        salesReturnId: salesReturnOf.get(v.id)!.id, sortOrder: ++sort, salesVoucherLineId: (l.sourceId && salesLine.get(l.sourceId)?.id) || null, itemId: item.itemId, itemName: text(l.description, 500) || item.itemName,
        returnAccount: account(l.debit) || '5213', creditAccount: account(l.credit) || '131', unit: unitName(l.unitId, item.mainUnit), quantity: num(l.quantity), unitPriceOc: num(l.unitPrice), amountOc: money(num(l.amountOc)), amount: money(num(l.amount)),
        discountRate: rate(l.discountRate), discountAmountOc: money(num(l.discountAmountOc)), discountAmount: money(num(l.discountAmount)), discountAccount: account(l.discountAccount) || null,
        vatRate: vatRate(l.vatRate) ?? 0, vatAmountOc: money(num(l.vatAmountOc)), vatAmount: money(num(l.vatAmount)), vatAccount: account(l.vatAccount) || null,
        extra: JSON.stringify({ salesVoucherNo: (l.sourceId && salesVoucherNoOfLine.get(l.sourceId)) || '' }),
      });
      salesReturnLineMisa.push(l);
    }
  }
  const salesReturnLineIds = await insertIds(trx, 'salesReturnLine', 'lineId', salesReturnLineRows);
  salesReturnLineMisa.forEach((l, i) => lineRef.set(l.id, salesReturnLineIds[i]!));

  /* ============================== Hàng mua trả lại ============================== */
  const purchaseReturns = read(`SELECT RefID id, RefNoFinance no, ${d('RefDate')} date, ${d('PostedDate')} posted, AccountObjectID objectId, AccountObjectName name, ReceiverAddress address, Receiver receiver, JournalMemo memo,
    CurrencyID currency, ExchangeRate exchangeRate FROM PUReturn ORDER BY PostedDate, RefNoFinance`);
  const purchaseReturnDetails = read(`SELECT RefDetailID id, RefID refId, InventoryItemID itemId, Description description, DebitAccount debit, CreditAccount credit, UnitID unitId, Quantity quantity, UnitPrice unitPrice, AmountOC amountOc, Amount amount,
    VATRate vatRate, VATAmountOC vatAmountOc, VATAmount vatAmount, VATAccount vatAccount, PUVoucherRefDetailID sourceId FROM PUReturnDetail ORDER BY RefID, SortOrder`);
  const purchaseReturnLinesOf = groupBy(purchaseReturnDetails, (l) => l.refId as string);
  const pretNo = uniqueCodes();
  const purchaseReturnRows = purchaseReturns.map((v) => {
    const lines = purchaseReturnLinesOf.get(v.id) ?? [];
    const goods = sum(lines, (l) => num(l.amount));
    const vat = sum(lines, (l) => num(l.vatAmount));
    const goodsOc = sum(lines, (l) => num(l.amountOc));
    const vatOc = sum(lines, (l) => num(l.vatAmountOc));
    const { postingDate, docDate } = dates(v);
    return {
      settlementMethod: 'OFFSET_DEBT', isStockOut: true, accountObjectId: object(v.objectId), vendorName: text(v.name) || null, address: text(v.address, 500) || null, ...currency(v),
      totalAmountOc: goodsOc, totalAmount: goods, totalVatOc: vatOc, totalVat: vat, totalPaymentOc: money(goodsOc + vatOc), totalPayment: money(goods + vat),
      docType: 'PURCHASE_RETURN_DEBIT', docNo: pretNo(text(v.no, 45) || 'TLM'), postingDate, docDate, personName: text(v.receiver) || null, description: text(v.memo, 500) || null,
      extra: JSON.stringify({ postingDate, voucherDate: docDate, header: { receiver: text(v.receiver), issueReason: text(v.memo, 500) } }),
      ...posted,
    };
  });
  await flagParty(purchaseReturnRows.map((r) => r.accountObjectId), 'isVendor');
  const purchaseReturnIds = await insertIds(trx, 'purchaseReturn', 'purchaseReturnId', purchaseReturnRows);
  const purchaseReturnOf = new Map(purchaseReturns.map((v, i) => [v.id as string, { id: purchaseReturnIds[i]!, row: purchaseReturnRows[i]! }]));
  purchaseReturns.forEach((v, i) => docRef.set(v.id, { type: 'PURCHASE_RETURN', id: purchaseReturnIds[i]!, no: purchaseReturnRows[i]!.docNo }));
  const purchaseReturnLineRows: Row[] = [];
  const purchaseReturnLineMisa: Row[] = [];
  for (const v of purchaseReturns) {
    let sort = 0;
    for (const l of purchaseReturnLinesOf.get(v.id) ?? []) {
      const item = itemFor(l.itemId);
      if (!item || !(num(l.quantity) > 0)) {
        note('Dòng hàng mua trả lại không có hàng hoặc số lượng 0 (bỏ)');
        continue;
      }
      purchaseReturnLineRows.push({
        purchaseReturnId: purchaseReturnOf.get(v.id)!.id, sortOrder: ++sort, purchaseVoucherLineId: (l.sourceId && purchaseLine.get(l.sourceId)?.id) || null, itemId: item.itemId, itemName: text(l.description, 500) || item.itemName,
        debitAccount: account(l.debit) || '331', creditAccount: account(l.credit) || '1561', unit: unitName(l.unitId, item.mainUnit), quantity: num(l.quantity), unitPriceOc: num(l.unitPrice), amountOc: money(num(l.amountOc)), amount: money(num(l.amount)),
        vatRate: vatRate(l.vatRate) ?? 0, vatAmountOc: money(num(l.vatAmountOc)), vatAmount: money(num(l.vatAmount)), vatAccount: account(l.vatAccount) || null, extra: JSON.stringify({}),
      });
      purchaseReturnLineMisa.push(l);
    }
  }
  const purchaseReturnLineIds = await insertIds(trx, 'purchaseReturnLine', 'lineId', purchaseReturnLineRows);
  const purchaseReturnLineOfDoc = new Map<string, { id: string; itemId: string; used: boolean }[]>();
  purchaseReturnLineMisa.forEach((l, i) => {
    lineRef.set(l.id, purchaseReturnLineIds[i]!);
    const list = purchaseReturnLineOfDoc.get(l.refId) ?? [];
    list.push({ id: purchaseReturnLineIds[i]!, itemId: purchaseReturnLineRows[i]!.itemId, used: false });
    purchaseReturnLineOfDoc.set(l.refId, list);
  });

  /* ============================== Kho: theo sổ kho của MISA ============================== */
  console.log('Đọc sổ kho...');
  const outwardOfSales = new Map(read(`SELECT INOutwardRefID outward, SAVoucherRefID voucher FROM SaleOutwardReference`).map((r) => [r.outward as string, r.voucher as string]));
  const salesLineOfOutward = new Map(read(`SELECT INOutwardRefDetailID outward, SAVoucherRefDetailID voucher FROM SaleOutwardReferenceDetail`).map((r) => [r.outward as string, r.voucher as string]));
  const returnLineOfInward = new Map(read(`SELECT InwardRefDetailID inward, SAReturnRefDetailID ret FROM SAReturnInwardReferenceDetail`).map((r) => [r.inward as string, r.ret as string]));
  const returnOfInward = new Map(read(`SELECT RefID id, SAReturnRefID ret FROM INInward WHERE SAReturnRefID IS NOT NULL`).map((r) => [r.id as string, r.ret as string]));
  const outwardInfo = new Map(read(`SELECT RefID id, ContactName contact, AccountObjectAddress address FROM INOutward`).map((r) => [r.id as string, r]));
  const inwardInfo = new Map(read(`SELECT RefID id, ContactName contact FROM INInward`).map((r) => [r.id as string, r]));

  const ledger = read(`SELECT RefID doc, RefDetailID detail, RefType type, RefNo no, ${d('RefDate')} date, ${d('PostedDate')} posted, StockID stockId, InventoryItemID itemId, UnitID unitId,
      InwardQuantity inQty, OutwardQuantity outQty, InwardAmount inAmount, OutwardAmount outAmount, MainInwardQuantity mainIn, MainOutwardQuantity mainOut, MainConvertRate rate, ExchangeRateOperator op,
      LotNo lot, ${d('ExpiryDate')} expiry, AccountNumber acc, CorrespondingAccountNumber corr, JournalMemo memo, Description description, AccountObjectID objectId, AccountObjectName name, EmployeeID employeeId
    FROM InventoryLedger WHERE PostedDate > '${openingDate}' AND RefType <> 611 ORDER BY PostedDate, INRefOrder, RefNo, SortOrder`);
  const inward = ledger.filter((r) => num(r.mainIn) > 0 && itemFor(r.itemId) && warehouseOf.has(r.stockId));
  const outward = ledger.filter((r) => num(r.mainOut) > 0 && itemFor(r.itemId) && warehouseOf.has(r.stockId));
  for (const r of ledger) if (!(num(r.mainIn) > 0) && !(num(r.mainOut) > 0) && (num(r.inAmount) || num(r.outAmount))) note('Dòng sổ kho không có số lượng nhưng có tiền (bỏ)');

  /* ---- Trừ lô: hạn gần nhất trước, tính trong bộ nhớ rồi mới ghi ---- */
  interface Layer { key: number; lineId: string | null; remaining: number; lot: string; expiry: string; date: string }
  interface Taken { layer: Layer; quantity: number }
  const layers = new Map<string, Layer[]>();
  let layerKey = 0;
  const addLayer = (itemId: string, warehouseId: string, layer: Omit<Layer, 'key'>) => {
    const key = `${itemId}|${warehouseId}`;
    const list = layers.get(key) ?? [];
    const made = { key: ++layerKey, ...layer };
    list.push(made);
    layers.set(key, list);
    return made;
  };
  const openingLayers = await sql<{ line_id: string; item_id: string; warehouse_id: string; q: string; lot_no: string | null; expiry_date: string | null; posting_date: string }>`
    SELECT l.line_id::text, l.item_id::text, l.warehouse_id::text, l.main_quantity::text AS q, l.lot_no, l.expiry_date::text, r.posting_date::text FROM stock_receipt_line l JOIN stock_receipt r ON r.stock_receipt_id = l.stock_receipt_id ORDER BY l.line_id`.execute(trx.withoutPlugins());
  for (const l of openingLayers.rows) addLayer(l.item_id, l.warehouse_id, { lineId: l.line_id, remaining: round4(Number(l.q)), lot: l.lot_no ?? '', expiry: l.expiry_date ?? '', date: l.posting_date });

  const inwardLayer = new Map<Row, Layer>();
  const picks = new Map<Row, Taken[]>();
  const lotDropped = new Set<Row>();
  const take = (row: Row, itemId: string, warehouseId: string) => {
    const mine = picks.get(row) ?? [];
    let need = round4(num(row.mainOut) - mine.reduce((s, p) => s + p.quantity, 0));
    if (need <= 0) return;
    const lot = lotDropped.has(row) ? '' : text(row.lot, 100);
    const open = (layers.get(`${itemId}|${warehouseId}`) ?? []).filter((l) => l.remaining > 0);
    const group = (l: Layer) => (!lot ? 0 : l.lot === lot ? 0 : !l.lot ? 1 : 2);
    open.sort((a, b) => group(a) - group(b) || (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.date.localeCompare(b.date) || a.key - b.key);
    for (const layer of open) {
      if (need <= 0) break;
      // Lô MISA ghi trên dòng xuất không còn đủ thì lấy lô khác, và dòng xuất không gắn số lô nữa.
      if (lot && group(layer) === 2) lotDropped.add(row);
      const quantity = round4(Math.min(layer.remaining, need));
      layer.remaining = round4(layer.remaining - quantity);
      need = round4(need - quantity);
      mine.push({ layer, quantity });
    }
    picks.set(row, mine);
  };
  const events = [...inward.map((row, seq) => ({ row, out: 0, seq })), ...outward.map((row, seq) => ({ row, out: 1, seq }))]
    .sort((a, b) => String(a.row.posted).localeCompare(String(b.row.posted)) || a.out - b.out || a.seq - b.seq);
  for (const e of events) {
    const itemId = itemOf.get(e.row.itemId)!;
    const warehouseId = warehouseOf.get(e.row.stockId)!.id;
    if (e.out) take(e.row, itemId, warehouseId);
    else inwardLayer.set(e.row, addLayer(itemId, warehouseId, { lineId: null, remaining: round4(num(e.row.mainIn)), lot: text(e.row.lot, 100), expiry: e.row.expiry ?? '', date: e.row.posted }));
  }
  // Dòng xuất âm: trừ vào phiếu nhập về sau.
  for (const row of outward) take(row, itemOf.get(row.itemId)!, warehouseOf.get(row.stockId)!.id);

  const stockLineValues = (row: Row, quantity: number, mainQuantity: number, amount: number) => {
    const item = itemFor(row.itemId)!;
    return {
      itemId: item.itemId, itemName: text(row.description, 500) || item.itemName, warehouseId: warehouseOf.get(row.stockId)!.id,
      unit: unitName(row.unitId, item.mainUnit), quantity, unitCost: round4(amount / quantity), mainUnit: item.mainUnit, conversionRate: num(row.rate) > 0 ? num(row.rate) : 1, conversionOperator: row.op === '/' ? '/' : '*',
      mainQuantity, mainUnitCost: round4(amount / mainQuantity), expiryDate: row.expiry ?? null,
    };
  };

  console.log('Ghi phiếu xuất kho...');
  const issueNo = uniqueCodes(new Set((await trx.selectFrom('stockIssue').select('docNo').execute()).map((r) => r.docNo.toLocaleLowerCase('vi'))));
  const issueDocs = [...groupBy(outward, (r) => r.doc as string)];
  const issueTypeOf = (type: number) => (type === 2020 ? 1 : type === 2032 ? 3 : type === 3030 ? 5 : 4);
  const issueRows = issueDocs.map(([doc, rows]) => {
    const head = rows[0]!;
    const type = issueTypeOf(num(head.type));
    const sale = type === 1 ? salesOf.get(outwardOfSales.get(doc) ?? '') : undefined;
    const info = outwardInfo.get(doc);
    return {
      issueType: type, docNo: issueNo(text(head.no, 45) || 'XK'), ...dates(head), accountObjectId: type === 3 ? null : object(head.objectId), objectName: text(head.name) || null, receiverName: text(info?.contact) || null,
      address: text(info?.address, 500) || null, description: text(head.memo, 500) || null, employeeId: type === 1 ? employee(head.employeeId) : null, salesVoucherId: sale?.id ?? null,
      purchaseReturnId: type === 5 ? (purchaseReturnOf.get(doc)?.id ?? null) : null, totalQuantity: round4(rows.reduce((s, r) => s + num(r.mainOut), 0)), totalAmount: sum(rows, (r) => num(r.outAmount)), ...posted,
    };
  });
  const issueIds = await insertIds(trx, 'stockIssue', 'stockIssueId', issueRows);
  const issueOf = new Map(issueDocs.map(([doc], i) => [doc, { id: issueIds[i]!, row: issueRows[i]! }]));

  const issueLineRows: Row[] = [];
  const issueLineSource: Row[] = [];
  const usedSalesLines = new Set<string>();
  for (const [doc, rows] of issueDocs) {
    const issue = issueOf.get(doc)!;
    let sort = 0;
    for (const row of rows) {
      const item = itemFor(row.itemId)!;
      const amount = money(num(row.outAmount));
      const misaSale = salesLineOfOutward.get(row.detail);
      let sale = misaSale ? salesLine.get(misaSale) : undefined;
      if (sale && usedSalesLines.has(sale.id)) sale = undefined;
      if (sale) usedSalesLines.add(sale.id);
      const returnLine = issue.row.issueType === 5 ? purchaseReturnLineOfDoc.get(doc)?.find((l) => !l.used && l.itemId === item.itemId) : undefined;
      if (returnLine) returnLine.used = true;
      const quantity = num(row.outQty) > 0 ? num(row.outQty) : num(row.mainOut);
      const allocated = (picks.get(row) ?? []).reduce((s, p) => s + p.quantity, 0);
      issueLineRows.push({
        stockIssueId: issue.id, sortOrder: ++sort, ...stockLineValues(row, quantity, num(row.mainOut), amount), costAmount: amount,
        debitAccount: account(row.corr) || item.cogsAccount || '632', creditAccount: account(row.acc) || item.inventoryAccount || '156', lotNo: lotDropped.has(row) ? null : text(row.lot, 100) || null,
        salesVoucherLineId: sale?.id ?? null, purchaseReturnLineId: returnLine?.id ?? null, saleUnitPrice: sale?.unitPrice ?? null, saleAmount: sale?.amount ?? null, department: sale?.department ?? null,
        isWaitingStock: issue.row.issueType === 1 && round4(num(row.mainOut) - allocated) > 0,
      });
      issueLineSource.push(row);
    }
  }
  const issueLineIds = await insertIds(trx, 'stockIssueLine', 'lineId', issueLineRows);
  const issueLineOfRow = new Map(issueLineSource.map((row, i) => [row, issueLineIds[i]!]));
  const issueLineOfDetail = new Map(issueLineSource.map((row, i) => [row.detail as string, issueLineIds[i]!]));
  await sql`UPDATE sales_voucher v SET is_issue_stock = TRUE WHERE EXISTS (SELECT 1 FROM stock_issue s WHERE s.sales_voucher_id = v.sales_voucher_id)`.execute(trx.withoutPlugins());

  console.log('Ghi phiếu nhập kho...');
  const receiptNo = uniqueCodes(new Set((await trx.selectFrom('stockReceipt').select('docNo').execute()).map((r) => r.docNo.toLocaleLowerCase('vi'))));
  const receiptDocs = [...groupBy(inward, (r) => r.doc as string)];
  const receiptRows = receiptDocs.map(([doc, rows]) => {
    const head = rows[0]!;
    const misaType = num(head.type);
    const purchase = [302, 352].includes(misaType) ? purchaseOf.get(doc) : undefined;
    const saleReturn = misaType === 2013 ? salesReturnOf.get(returnOfInward.get(doc) ?? '') : undefined;
    const type = [302, 352].includes(misaType) ? 1 : misaType === 2013 ? 3 : misaType === 2032 ? 4 : 5;
    return {
      receiptType: type, docNo: receiptNo(text(head.no, 45) || 'NK'), ...dates(head), accountObjectId: object(head.objectId), objectName: text(head.name) || null, delivererName: text(inwardInfo.get(doc)?.contact) || null,
      description: text(head.memo, 500) || null, employeeId: type === 1 ? employee(head.employeeId) : null, purchaseVoucherId: purchase?.id ?? null, salesReturnId: saleReturn?.id ?? null,
      transferIssueId: type === 4 ? (issueOf.get(doc)?.id ?? null) : null, totalQuantity: round4(rows.reduce((s, r) => s + num(r.mainIn), 0)), totalAmount: sum(rows, (r) => num(r.inAmount)), ...posted,
    };
  });
  const receiptIds = await insertIds(trx, 'stockReceipt', 'stockReceiptId', receiptRows);
  const receiptOf = new Map(receiptDocs.map(([doc], i) => [doc, { id: receiptIds[i]!, row: receiptRows[i]! }]));

  const receiptLineRows: Row[] = [];
  const receiptLineSource: Row[] = [];
  const usedReturnLines = new Set<string>();
  const vatLeft = new Map<string, number>();
  for (const [doc, rows] of receiptDocs) {
    const receipt = receiptOf.get(doc)!;
    let sort = 0;
    for (const row of rows) {
      const item = itemFor(row.itemId)!;
      const amount = money(num(row.inAmount));
      const bought = receipt.row.receiptType === 1 ? purchaseLine.get(row.detail) : undefined;
      // Một dòng mua nhập làm nhiều lô: thuế chỉ ghi vào lô đầu.
      const vat = bought && !vatLeft.has(bought.id) ? bought.vat : 0;
      if (bought) vatLeft.set(bought.id, 0);
      let returnLineId: string | null = null;
      if (receipt.row.receiptType === 3) {
        const misaLine = returnLineOfInward.get(row.detail);
        const found = misaLine ? lineRef.get(misaLine) : undefined;
        if (found && !usedReturnLines.has(found)) {
          usedReturnLines.add(found);
          returnLineId = found;
        }
      }
      const quantity = num(row.inQty) > 0 ? num(row.inQty) : num(row.mainIn);
      receiptLineRows.push({
        stockReceiptId: receipt.id, sortOrder: ++sort, ...stockLineValues(row, quantity, num(row.mainIn), amount), amount, vatAmount: vat,
        debitAccount: account(row.acc) || item.inventoryAccount || '156', creditAccount: account(row.corr) || null, lotNo: text(row.lot, 100) || null,
        purchaseVoucherLineId: bought?.id ?? null, salesReturnLineId: returnLineId, transferIssueLineId: receipt.row.receiptType === 4 ? (issueLineOfDetail.get(row.detail) ?? null) : null,
      });
      receiptLineSource.push(row);
    }
  }
  const receiptLineIds = await insertIds(trx, 'stockReceiptLine', 'lineId', receiptLineRows);
  receiptLineSource.forEach((row, i) => (inwardLayer.get(row)!.lineId = receiptLineIds[i]!));

  console.log('Ghi phân bổ lô...');
  const allocations: Row[] = [];
  for (const row of outward) {
    const mine = picks.get(row) ?? [];
    if (!mine.length) continue;
    const total = money(num(row.outAmount));
    const need = num(row.mainOut);
    const full = round4(need - mine.reduce((s, p) => s + p.quantity, 0)) <= 0;
    let rest = total;
    mine.forEach((p, i) => {
      const amount = full && i === mine.length - 1 ? money(rest) : money((total * p.quantity) / need);
      rest -= amount;
      allocations.push({ stockIssueLineId: issueLineOfRow.get(row)!, stockReceiptLineId: p.layer.lineId!, quantity: p.quantity, unitCost: round4(total / need), amount });
    });
  }
  await insertAll(trx, 'stockIssueAllocation', allocations, 3000);
  note('Dòng xuất bỏ số lô MISA vì lô đó không còn đủ', lotDropped.size);

  // Một chứng từ MISA có cả phiếu nhập, phiếu xuất (chuyển kho): bút toán gắn vào phiếu xuất.
  for (const [doc, receipt] of receiptOf) if (!docRef.has(doc)) docRef.set(doc, returnOfInward.has(doc) && salesReturnOf.has(returnOfInward.get(doc)!) ? docRef.get(returnOfInward.get(doc)!)! : { type: 'STOCK_RECEIPT', id: receipt.id, no: receipt.row.docNo });
  for (const [doc, issue] of issueOf) {
    const sale = outwardOfSales.get(doc);
    const saleRef = sale ? docRef.get(sale) : undefined;
    if (saleRef) docRef.set(doc, saleRef);
    else if (!docRef.has(doc) || docRef.get(doc)!.type === 'STOCK_RECEIPT') docRef.set(doc, { type: 'STOCK_ISSUE', id: issue.id, no: issue.row.docNo });
  }
  for (const [outwardLine, salesMisaLine] of salesLineOfOutward) {
    const found = lineRef.get(salesMisaLine);
    if (found) lineRef.set(outwardLine, found);
  }

  /* ============================== Kiểm kê kho ============================== */
  const audits = read(`SELECT RefID id, RefNo no, ${d('RefDate')} date, ${d('AuditDate')} auditDate, StockID stockId, JournalMemo memo, Summary summary, INInwardRefID inwardId, INOutwardRefID outwardId FROM INAudit ORDER BY RefDate, RefNo`);
  const auditLines = groupBy(read(`SELECT RefID refId, InventoryItemID itemId, UnitID unitId, StockID stockId, QuantityOnBook book, QuantityAudit counted, GoodQuantity good FROM INAuditDetail ORDER BY RefID, SortOrder`), (r) => r.refId as string);
  const auditNo = uniqueCodes();
  const auditRows = audits.map((a) => {
    return {
      kind: 'STOCK', docNo: auditNo(text(a.no, 45) || 'KK'), countDate: a.date, countToDate: a.auditDate && a.auditDate < a.date ? a.auditDate : a.date, warehouseId: (a.stockId && warehouseOf.get(a.stockId)?.id) || null,
      purpose: text(a.memo, 500) || null, conclusion: text(a.summary, 500) || null, isResolved: true, createdBy,
    };
  });
  const auditIds = await insertIds(trx, 'stocktake', 'stocktakeId', auditRows);
  const auditLineRows = audits.flatMap((a, i) => {
    let sort = 0;
    return (auditLines.get(a.id) ?? []).flatMap((l) => {
      const item = itemFor(l.itemId);
      if (!item) return [];
      return [{ stocktakeId: auditIds[i]!, sortOrder: ++sort, itemId: item.itemId, warehouseId: (l.stockId && warehouseOf.get(l.stockId)?.id) || null, unit: unitName(l.unitId, item.mainUnit), bookQuantity: num(l.book), countedQuantity: num(l.counted), goodQuantity: num(l.good), action: 'NONE' }];
    });
  });
  await insertAll(trx, 'stocktakeLine', auditLineRows);

  /* ============================== Thu, chi, ngân hàng ============================== */
  console.log('Ghi phiếu thu, chi, ngân hàng...');
  const cashFund = (await defaultFund(trx, 'CASH')).fundId;
  /** Tài khoản ngân hàng của chứng từ: [bên Nợ, bên Có], dùng khi dòng sổ cái không ghi. */
  const bankOfDoc = new Map<string, { debit: string | null; credit: string | null }>();
  const fundNumbers = new Map<string, (v: string) => string>();
  const fundNo = (type: string, value: string) => {
    if (!fundNumbers.has(type)) fundNumbers.set(type, uniqueCodes());
    return fundNumbers.get(type)!(value);
  };
  const header = `RefID id, RefNoFinance no, ${d('RefDate')} date, ${d('PostedDate')} posted, JournalMemo memo, CurrencyID currency, ExchangeRate exchangeRate, TotalAmountOC totalOc, TotalAmount total`;
  const party = `AccountObjectID objectId, AccountObjectName name, AccountObjectAddress address, EmployeeID employeeId`;
  const detail = `RefDetailID id, RefID refId, Description description, DebitAccount debit, CreditAccount credit, AmountOC amountOc, Amount amount`;
  const reasonOf = (docType: string, debit: string, credit: string) => {
    if (docType.endsWith('RECEIPT')) return credit.startsWith('131') ? 'CUSTOMER_PAYMENT' : credit.startsWith('11') ? 'BANK_WITHDRAWAL' : credit.startsWith('141') ? 'ADVANCE_RETURN' : credit.startsWith('133') ? 'VAT_REFUND' : 'OTHER_RECEIPT';
    if (debit.startsWith('331')) return 'VENDOR_PAYMENT';
    if (debit.startsWith('141')) return 'EMPLOYEE_ADVANCE';
    if (debit.startsWith('11')) return 'BANK_DEPOSIT';
    if (debit.startsWith('334')) return 'SALARY_PAYMENT';
    if (debit.startsWith('3334')) return 'CIT_PROVISIONAL';
    if (debit.startsWith('333')) return 'TAX_PAYMENT';
    if (debit.startsWith('3383') || debit.startsWith('3384') || debit.startsWith('3386')) return 'INSURANCE_PAYMENT';
    return 'OTHER_PAYMENT';
  };
  const cashSources = [
    { docType: 'CASH_RECEIPT', table: 'CAReceipt', head: `${header}, ${party}, AccountObjectContactName person`, line: `${detail}, AccountObjectID objectId` },
    { docType: 'CASH_PAYMENT', table: 'CAPayment', head: `${header}, ${party}, AccountObjectContactName person`, line: `${detail}, AccountObjectID objectId, OrganizationUnitID departmentId, ExpenseItemID expenseId` },
    { docType: 'BANK_RECEIPT', table: 'BADeposit', head: `${header}, ${party}, BankAccountID bankId`, line: `${detail}, AccountObjectID objectId` },
    { docType: 'BANK_PAYMENT', table: 'BAWithDraw', head: `${header}, ${party}, BankAccountID bankId`, line: `${detail}, AccountObjectID objectId, OrganizationUnitID departmentId, ExpenseItemID expenseId` },
    { docType: 'INTERNAL_TRANSFER', table: 'BAInternalTransfer', head: `${header}, FromBankAccountID fromId, ToBankAccountID toId`, line: detail },
  ];
  for (const source of cashSources) {
    const transfer = source.docType === 'INTERNAL_TRANSFER';
    const heads = read(`SELECT ${source.head} FROM ${source.table} ORDER BY PostedDate, RefNoFinance`);
    const details = groupBy(read(`SELECT ${source.line} FROM ${source.table}Detail ORDER BY RefID, SortOrder`), (l) => l.refId as string);
    const fundFor = (v: Row) => (transfer ? fundOf.get(v.fromId) : source.docType.startsWith('BANK') ? fundOf.get(v.bankId) : cashFund);
    const kept = heads.filter((v) => fundFor(v) || (note('Phiếu ngân hàng không tìm thấy tài khoản ngân hàng (bỏ)'), false));
    const rows = kept.map((v) => {
      const first = details.get(v.id)?.[0];
      return {
        docType: source.docType, docNo: fundNo(source.docType, text(v.no, 45) || 'PT'), ...dates(v), fundId: fundFor(v)!, accountObjectId: object(v.objectId), objectName: text(v.name) || null, personName: text(v.person) || null, address: text(v.address, 500) || null,
        reasonCode: transfer ? 'INTERNAL_TRANSFER' : reasonOf(source.docType, account(first?.debit), account(first?.credit)), description: text(v.memo, 500) || null, employeeId: employee(v.employeeId), ...currency(v),
        totalAmountOc: money(num(v.totalOc)), totalAmount: money(num(v.total)), extra: JSON.stringify({}), ...posted,
      };
    });
    const ids = await insertIds(trx, 'cashVoucher', 'cashVoucherId', rows);
    kept.forEach((v, i) => {
      docRef.set(v.id, { type: 'CASH_VOUCHER', id: ids[i]!, no: rows[i]!.docNo });
      if (transfer) bankOfDoc.set(v.id, { debit: fundOf.get(v.toId) ?? null, credit: fundOf.get(v.fromId) ?? null });
      else if (v.bankId) bankOfDoc.set(v.id, { debit: fundOf.get(v.bankId) ?? null, credit: fundOf.get(v.bankId) ?? null });
    });
    const lineRows: Row[] = [];
    const misaLines: Row[] = [];
    kept.forEach((v, i) => {
      (details.get(v.id) ?? []).forEach((l, index) => {
        const partner = object(l.objectId);
        lineRows.push({
          cashVoucherId: ids[i]!, sortOrder: index + 1, description: text(l.description, 500) || null, debitAccount: account(l.debit) || '1111', creditAccount: account(l.credit) || '1111', amountOc: money(num(l.amountOc)), amount: money(num(l.amount)),
          accountObjectId: partner, objectName: partner ? (objects.get(partner)?.objectName ?? null) : null, bankFundId: transfer ? (fundOf.get(v.toId) ?? null) : null, department: department(l.departmentId), expenseItem: (l.expenseId && expenseOf.get(l.expenseId)) || null,
          extra: JSON.stringify({}),
        });
        misaLines.push(l);
      });
    });
    const lineIds = await insertIds(trx, 'cashVoucherLine', 'lineId', lineRows);
    misaLines.forEach((l, i) => lineRef.set(l.id, lineIds[i]!));
  }

  /* ============================== Sổ cái ============================== */
  console.log('Ghi sổ cái...');
  const where = (from: string, to: string) => `PostedDate >= '${from}' AND PostedDate < '${to}' AND PostedDate > '${openingDate}' AND RefType NOT BETWEEN 600 AND 699`;
  const months = read(`SELECT DISTINCT CONVERT(char(7), PostedDate, 23) m FROM GeneralLedger WHERE PostedDate > '${openingDate}' AND RefType NOT BETWEEN 600 AND 699`).map((r) => r.m as string).sort();
  const others = new Map<string, string>();
  let otherId = 0;
  const clearing = account('3388') || account('338');
  const debt = (no: string) => no.startsWith('131') || no.startsWith('331');
  const glKey = (r: Row, debit: unknown, credit: unknown, amount: unknown) => `${r.doc}|${r.detail ?? ''}|${debit}|${credit}|${num(amount)}`;
  for (const month of months) {
    const next = new Date(`${month}-01T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const range = where(`${month}-01`, next.toISOString().slice(0, 10));
    const rows = read(`SELECT RefID doc, RefDetailID detail, RefType type, RefNo no, ${d('RefDate')} date, ${d('PostedDate')} posted, AccountNumber debit, CorrespondingAccountNumber credit, DebitAmount amount, DebitAmountOC amountOc,
        CurrencyID currency, AccountObjectID objectId, EmployeeID employeeId, InventoryItemID itemId, ExpenseItemID expenseId, OrganizationUnitID departmentId, OrderID orderId, PUOrderRefID poId, BankAccountID bankId, Description description, JournalMemo memo
      FROM GeneralLedger WHERE ${range} AND DebitAmount <> 0 ORDER BY PostedDate, RefNo, RefOrder`);
    // Dòng bên Có của cùng bút toán: đối tượng và tài khoản ngân hàng của bên Có.
    const creditSide = new Map<string, Row>();
    for (const r of read(`SELECT RefID doc, RefDetailID detail, AccountNumber credit, CorrespondingAccountNumber debit, CreditAmount amount, AccountObjectID objectId, BankAccountID bankId
        FROM GeneralLedger WHERE ${range} AND CreditAmount <> 0 AND (AccountNumber LIKE '11[12]%' OR AccountNumber LIKE '[13]31%')`)) creditSide.set(glKey(r, r.debit, r.credit, r.amount), r);
    const entries = rows.flatMap((r) => {
      const debit = text(r.debit, 20);
      const credit = text(r.credit, 20);
      let ref = docRef.get(r.doc);
      if (!ref) {
        if (!others.has(r.doc)) others.set(r.doc, String(++otherId));
        ref = { type: num(r.type) === 4012 ? 'CLOSING_ENTRY' : 'GL_VOUCHER', id: others.get(r.doc)!, no: text(r.no, 50) };
      }
      const mirror = creditSide.get(glKey(r, debit, credit, r.amount));
      const debitParty = object(r.objectId);
      const creditParty = object(mirror?.objectId);
      const banks = bankOfDoc.get(r.doc);
      const fundFor = (no: string, bankId: unknown, fallback: string | null | undefined) => (no.startsWith('111') ? cashFund : no.startsWith('112') ? ((bankId && fundOf.get(bankId as string)) || fallback || null) : null);
      const entry = {
        refType: ref.type, refId: ref.id, refLineId: (r.detail && lineRef.get(r.detail)) || null, postingDate: r.posted, docDate: r.date && r.date < r.posted ? r.date : r.posted, docNo: ref.no || text(r.no, 50),
        description: text(r.description, 500) || text(r.memo, 500) || null, debitAccount: debit, creditAccount: credit, amountOc: money(num(r.amountOc)), amount: money(num(r.amount)), currencyCode: text(r.currency, 3) || 'VND',
        accountObjectId: (debt(credit) && !debt(debit) ? (creditParty ?? debitParty) : (debitParty ?? creditParty)) ?? null, employeeId: employee(r.employeeId), itemId: (r.itemId && itemOf.get(r.itemId)) || null,
        expenseItem: (r.expenseId && expenseOf.get(r.expenseId)) || null, department: department(r.departmentId), salesOrderId: (r.orderId && maps.salesOrderIdOf.get(r.orderId)) || null, purchaseOrderId: (r.poId && maps.purchaseOrderIdOf.get(r.poId)) || null,
        debitFundId: fundFor(debit, r.bankId, banks?.debit), creditFundId: fundFor(credit, mirror?.bankId, banks?.credit),
      };
      // Sổ cái của phần mềm mỗi dòng chỉ có một đối tượng `[GIẢ ĐỊNH]`: cấn trừ giữa hai đối tượng tách qua TK 3388, số dư 3388 bằng 0.
      if (!(clearing && debt(debit) && debt(credit) && debitParty && creditParty && debitParty !== creditParty)) return [entry];
      note(SPLIT_NOTE, entry.amount);
      return [{ ...entry, creditAccount: clearing, accountObjectId: debitParty }, { ...entry, debitAccount: clearing, accountObjectId: creditParty }];
    });
    await insertAll(trx, 'generalLedger', entries, 2000);
    console.log(`  ${month}: ${entries.length} bút toán`);
  }
}
