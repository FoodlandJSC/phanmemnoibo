/** Danh mục phụ và đơn hàng: khoản mục chi phí, loại CCDC, giá mua cố định và gần nhất, đơn mua, đơn bán, báo giá, CCDC. Chứng từ xem documents.ts. */
import type { Transaction } from 'kysely';
import type { Actor } from '@/common/auth-context';
import type { DB } from '@/db/schema';
import { chunks, day, groupBy, money, note, num, rate, read, text, uniqueCodes, vatRate, type Row } from './source';

type Trx = Transaction<DB>;

export interface Maps {
  unitOf: Map<string, string>;
  itemOf: Map<string, string>;
  objectOf: Map<string, string>;
  warehouseOf: Map<string, { id: string; code: string }>;
  departmentOf: Map<string, string>;
  termOf: Map<string, string>;
  /** Trả số tài khoản nếu có trong hệ thống tài khoản, không thì chuỗi rỗng. */
  account: (no: unknown) => string;
}

async function tree(trx: Trx, kind: string, rows: Row[]) {
  const codeOf = new Map(rows.map((r) => [r.id as string, text(r.code, 50)]));
  for (const r of [...rows].sort((a, b) => num(a.grade) - num(b.grade))) {
    const code = codeOf.get(r.id)!;
    await trx
      .insertInto('catalogEntry')
      .values({ kind, code, name: text(r.name) || code, parentCode: (r.parentId && codeOf.get(r.parentId)) || null, isActive: !r.inactive, attrs: '{}' })
      .onConflict((oc) => oc.columns(['kind', 'code']).doNothing())
      .execute();
  }
  return codeOf;
}

export async function importHistory(trx: Trx, maps: Maps, actor: Actor) {
  const { unitOf, itemOf, objectOf, warehouseOf, departmentOf, termOf, account } = maps;
  const items = new Map((await trx.selectFrom('item').select(['itemId', 'itemCode', 'itemName', 'mainUnit']).execute()).map((i) => [i.itemId, i]));
  const object = (id: unknown) => (id ? (objectOf.get(id as string) ?? null) : null);
  // Đơn chỉ ghi tên mà không chọn đối tượng: nối theo đúng tên nếu có đúng một đối tượng tên đó.
  const byName = new Map<string, string | null>();
  for (const o of await trx.selectFrom('accountObject').select(['accountObjectId', 'objectName']).execute()) byName.set(o.objectName, byName.has(o.objectName) ? null : o.accountObjectId);
  const party = (o: Row) => object(o.objectId) ?? (o.name ? (byName.get(text(o.name)) ?? null) : null);
  const employees = new Set((await trx.selectFrom('accountObject').select('accountObjectId').where('isEmployee', '=', true).execute()).map((r) => r.accountObjectId));
  const employee = (id: unknown) => {
    const found = object(id);
    return found && employees.has(found) ? found : null;
  };

  /* ---------- Khoản mục chi phí, loại công cụ dụng cụ ---------- */
  const expenseOf = await tree(trx, 'EXPENSE_ITEM', read(`SELECT ExpenseItemID id, ParentID parentId, ExpenseItemCode code, ExpenseItemName name, Grade grade, Inactive inactive FROM ExpenseItem`));
  const toolTypeOf = await tree(trx, 'TOOL_TYPE', read(`SELECT SupplyCategoryID id, ParentID parentId, SupplyCategoryCode code, SupplyCategoryName name, Grade grade, Inactive inactive FROM SupplyCategory`));

  /* ---------- Giá mua cố định theo đơn vị, loại tiền ---------- */
  console.log('Đọc giá mua...');
  const havePrice = new Set((await trx.selectFrom('itemPrice').select(['itemId', 'unit', 'currencyCode']).where('priceKind', '=', 'PURCHASE_FIXED').execute()).map((p) => `${p.itemId}|${p.unit ?? ''}|${p.currencyCode}`));
  const prices: { itemId: string; priceKind: string; unit: string | null; currencyCode: string; price: number }[] = [];
  for (const p of read(`SELECT InventoryItemID itemId, CurrencyID currency, UnitID unitId, UnitPrice price FROM InventoryItemPurchaseFixedUnitPrice WHERE UnitPrice > 0 ORDER BY InventoryItemID, SortOrder`)) {
    const itemId = itemOf.get(p.itemId);
    if (!itemId) continue;
    const name = p.unitId ? unitOf.get(p.unitId) : undefined;
    const unit = name && name !== items.get(itemId)!.mainUnit ? name : null;
    const currencyCode = text(p.currency, 3) || 'VND';
    const key = `${itemId}|${unit ?? ''}|${currencyCode}`;
    if (havePrice.has(key)) continue;
    havePrice.add(key);
    prices.push({ itemId, priceKind: 'PURCHASE_FIXED', unit, currencyCode, price: num(p.price) });
  }
  for (const part of chunks(prices, 2000)) await trx.insertInto('itemPrice').values(part).execute();

  // Đơn giá mua gần nhất của vật tư: chỉ lấy giá VND theo đơn vị chính (đơn vị khác không quy đổi được chắc chắn).
  const lastPrice = new Map<string, number>();
  for (const p of read(`SELECT InventoryItemID itemId, UnitID unitId, UnitPrice price FROM InventoryItemPurchaseUnitPrice WHERE UnitPrice > 0 AND CurrencyID = 'VND' ORDER BY InventoryItemID, SortOrder`)) {
    const itemId = itemOf.get(p.itemId);
    if (!itemId || lastPrice.has(itemId)) continue;
    const name = p.unitId ? unitOf.get(p.unitId) : undefined;
    if (!name || name === items.get(itemId)!.mainUnit) lastPrice.set(itemId, num(p.price));
  }
  for (const part of chunks([...lastPrice], 2000)) await trx.insertInto('itemPrice').values(part.map(([itemId, price]) => ({ itemId, priceKind: 'PURCHASE_LAST', unit: null, currencyCode: 'VND', price }))).execute();

  /** Cột chung của dòng đơn mua, đơn bán, báo giá; null = dòng không nhập được (không có hàng, số lượng 0). */
  const line = (l: Row, sortOrder: number) => {
    const itemId = l.itemId ? itemOf.get(l.itemId) : undefined;
    if (!itemId || !(num(l.quantity) > 0)) return (note('Dòng đơn hàng, báo giá không có hàng hoặc số lượng 0 (bỏ)'), null);
    const item = items.get(itemId)!;
    // Phần mềm tính tiền CK, thuế từ tỷ lệ; MISA cho sửa tay số tiền. Đổi tỷ lệ để ra đúng tiền của MISA:
    // có tiền CK mà không có tỷ lệ thì suy tỷ lệ; có thuế suất mà tiền thuế bằng 0 thì để trống thuế suất.
    const gross = num(l.quantity) * num(l.unitPrice);
    let discountRate = rate(l.discountRate);
    if (!discountRate && num(l.discountAmountOc) > 0 && gross > 0) {
      discountRate = rate(Math.round((num(l.discountAmountOc) / gross) * 1_000_000) / 10_000);
      note('Dòng có tiền chiết khấu nhưng không có tỷ lệ (suy tỷ lệ)');
    }
    let tax = vatRate(l.vatRate);
    if (tax && !num(l.vatAmountOc) && Math.round((gross * (1 - discountRate / 100) * tax) / 100) >= 1) {
      tax = null;
      note('Dòng có thuế suất nhưng tiền thuế bằng 0 (để trống thuế suất)');
    }
    return {
      sortOrder,
      itemId,
      itemName: text(l.description, 500) || item.itemName,
      unit: (l.unitId && unitOf.get(l.unitId)) || item.mainUnit,
      quantity: num(l.quantity),
      unitPriceOc: num(l.unitPrice),
      amountOc: money(num(l.amountOc)),
      amount: money(num(l.amount)),
      discountRate,
      discountAmountOc: money(num(l.discountAmountOc)),
      discountAmount: money(num(l.discountAmount)),
      vatRate: tax,
      vatAmountOc: money(num(l.vatAmountOc)),
      vatAmount: money(num(l.vatAmount)),
    };
  };
  const totals = (o: Row) => ({
    currencyCode: text(o.currency, 3) || 'VND',
    exchangeRate: num(o.exchangeRate) > 0 ? num(o.exchangeRate) : 1,
    totalAmountOc: money(num(o.totalOc)),
    totalAmount: money(num(o.total)),
    totalDiscountOc: money(num(o.discountOc)),
    totalDiscount: money(num(o.discount)),
    totalVatOc: money(num(o.vatOc)),
    totalVat: money(num(o.vat)),
    totalPaymentOc: money(num(o.totalOc) - num(o.discountOc) + num(o.vatOc)),
    totalPayment: money(num(o.total) - num(o.discount) + num(o.vat)),
  });
  const headerCols = `CurrencyID currency, ExchangeRate exchangeRate, TotalAmountOC totalOc, TotalAmount total, TotalDiscountAmountOC discountOc, TotalDiscountAmount discount, TotalVATAmountOC vatOc, TotalVATAmount vat`;
  const lineCols = `RefID refId, InventoryItemID itemId, Description description, UnitID unitId, Quantity quantity, UnitPrice unitPrice, AmountOC amountOc, Amount amount, DiscountRate discountRate, DiscountAmountOC discountAmountOc, DiscountAmount discountAmount, VATRate vatRate, VATAmountOC vatAmountOc, VATAmount vatAmount`;

  /* ---------- Đơn mua hàng ---------- */
  console.log('Đọc đơn mua hàng...');
  const poNo = uniqueCodes();
  const purchaseOrders = read(`SELECT RefID id, RefNo no, CONVERT(char(10), RefDate, 23) date, Status status, AccountObjectID objectId, AccountObjectName name, AccountObjectAddress address, AccountObjectTaxCode taxCode, EmployeeID employeeId,
    CONVERT(char(10), ReceiveDate, 23) receiveDate, ReceiveAddress receiveAddress, PaymentTermID termId, DueDay dueDay, JournalMemo memo, OtherTerm otherTerm, ${headerCols} FROM PUOrder ORDER BY RefDate, RefNo`);
  const poRows = purchaseOrders.map((o) => ({
    orderNo: poNo(text(o.no, 45) || 'DMH'),
    orderDate: o.date as string,
    accountObjectId: party(o),
    vendorName: text(o.name) || null,
    address: text(o.address, 500) || null,
    taxCode: text(o.taxCode, 20) || null,
    employeeId: employee(o.employeeId),
    expectedDate: day(o.receiveDate),
    deliveryPlace: text(o.receiveAddress, 500) || null,
    paymentTerm: (o.termId && termOf.get(o.termId)) || null,
    creditDays: num(o.dueDay) > 0 ? Math.round(num(o.dueDay)) : null,
    description: text(o.memo, 500) || null,
    otherTerms: text(o.otherTerm, 1000) || null,
    // MISA và phần mềm cùng mã: 0 chưa, 1 đang, 2 hoàn thành, 3 hủy.
    status: num(o.status),
    ...totals(o),
    createdBy: actor.user.id,
  }));
  for (const part of chunks(poRows, 1000)) await trx.insertInto('purchaseOrder').values(part).execute();
  const poIds = new Map((await trx.selectFrom('purchaseOrder').select(['purchaseOrderId', 'orderNo']).execute()).map((r) => [r.orderNo, r.purchaseOrderId]));
  const poLines = groupBy(read(`SELECT ${lineCols}, RefDetailID detailId, StockID stockId, QuantityReceipt received FROM PUOrderDetail ORDER BY RefID, SortOrder`), (l) => l.refId as string);
  const poDetailIds: string[] = [];
  const poLineRows = purchaseOrders.flatMap((o, i) => {
    const purchaseOrderId = poIds.get(poRows[i]!.orderNo)!;
    let sort = 0;
    return (poLines.get(o.id) ?? []).flatMap((l) => {
      const base = line(l, ++sort);
      if (base) poDetailIds.push(l.detailId);
      return base ? [{ ...base, purchaseOrderId, warehouseId: (l.stockId && warehouseOf.get(l.stockId)?.id) || null, receivedBefore: Math.max(num(l.received), 0) }] : [];
    });
  });
  const poLineIds: string[] = [];
  for (const part of chunks(poLineRows, 2000)) for (const r of await trx.insertInto('purchaseOrderLine').values(part).returning('lineId').execute()) poLineIds.push(r.lineId);

  /* ---------- Đơn đặt hàng (bán) ---------- */
  console.log('Đọc đơn đặt hàng...');
  const soNo = uniqueCodes();
  const salesOrders = read(`SELECT RefID id, RefNo no, CONVERT(char(10), RefDate, 23) date, Status status, AccountObjectID objectId, AccountObjectName name, AccountObjectAddress address, AccountObjectTaxCode taxCode, Receiver receiver, EmployeeID employeeId,
    CONVERT(char(10), DeliveryDate, 23) deliveryDate, ShippingAddress shipping, PaymentTermID termId, DueDay dueDay, JournalMemo memo, OtherTerm otherTerm, LastYearInvoiceAmount invoiced, ${headerCols} FROM SAOrder ORDER BY RefDate, RefNo`);
  const soRows = salesOrders.map((o) => ({
    orderNo: soNo(text(o.no, 45) || 'DDH'),
    orderDate: o.date as string,
    accountObjectId: party(o),
    customerName: text(o.name) || null,
    address: text(o.address, 500) || null,
    taxCode: text(o.taxCode, 20) || null,
    contactName: text(o.receiver) || null,
    employeeId: employee(o.employeeId),
    deliveryDate: day(o.deliveryDate),
    deliveryAddress: text(o.shipping, 500) || null,
    paymentTerm: (o.termId && termOf.get(o.termId)) || null,
    description: text(o.memo, 500) || null,
    status: num(o.status),
    invoicedBefore: Math.max(money(num(o.invoiced)), 0),
    extra: JSON.stringify({ creditDays: num(o.dueDay) > 0 ? Math.round(num(o.dueDay)) : null, otherTerms: text(o.otherTerm, 1000) }),
    ...totals(o),
    createdBy: actor.user.id,
  }));
  for (const part of chunks(soRows, 1000)) await trx.insertInto('salesOrder').values(part).execute();
  const soIds = new Map((await trx.selectFrom('salesOrder').select(['salesOrderId', 'orderNo']).execute()).map((r) => [r.orderNo, r.salesOrderId]));
  const soLines = groupBy(read(`SELECT ${lineCols}, RefDetailID detailId, StockID stockId, IsPromotion promotion, QuantityDeliveredSA deliveredSale, QuantityDeliveredIN deliveredStock FROM SAOrderDetail ORDER BY RefID, SortOrder`), (l) => l.refId as string);
  const soDetailIds: string[] = [];
  const soLineRows = salesOrders.flatMap((o, i) => {
    const salesOrderId = soIds.get(soRows[i]!.orderNo)!;
    let sort = 0;
    return (soLines.get(o.id) ?? []).flatMap((l) => {
      const base = line(l, ++sort);
      if (base) soDetailIds.push(l.detailId);
      return base ? [{ ...base, salesOrderId, warehouseId: (l.stockId && warehouseOf.get(l.stockId)?.id) || null, extra: JSON.stringify({ isPromotion: !!l.promotion }),
        // MISA đếm số đã giao theo chứng từ bán và theo phiếu xuất kho; lấy số lớn hơn.
        deliveredBefore: Math.max(num(l.deliveredSale), num(l.deliveredStock), 0) }] : [];
    });
  });
  const soLineIds: string[] = [];
  for (const part of chunks(soLineRows, 1500)) for (const r of await trx.insertInto('salesOrderLine').values(part).returning('lineId').execute()) soLineIds.push(r.lineId);

  /* ---------- Báo giá ---------- */
  const quoteNo = uniqueCodes();
  const quotes = read(`SELECT RefID id, RefNo no, CONVERT(char(10), RefDate, 23) date, CONVERT(char(10), EffectiveDate, 23) validUntil, AccountObjectID objectId, AccountObjectName name, AccountObjectAddress address, AccountObjectTaxCode taxCode,
    AccountObjectContactName contact, EmployeeID employeeId, JournalMemo memo, ${headerCols} FROM SAQuote ORDER BY RefDate, RefNo`);
  const quoteLines = groupBy(read(`SELECT ${lineCols}, IsPromotion promotion FROM SAQuoteDetail ORDER BY RefID, SortOrder`), (l) => l.refId as string);
  for (const q of quotes) {
    const accountObjectId = object(q.objectId);
    if (!accountObjectId) {
      note('Báo giá không có khách hàng (bỏ)');
      continue;
    }
    const validUntil = day(q.validUntil);
    const { quotationId } = await trx
      .insertInto('quotation')
      .values({
        quotationNo: quoteNo(text(q.no, 45) || 'BG'), quotationDate: q.date, validUntil: validUntil && validUntil >= q.date ? validUntil : null, accountObjectId, customerName: text(q.name) || null, address: text(q.address, 500) || null,
        taxCode: text(q.taxCode, 20) || null, contactName: text(q.contact) || null, employeeId: employee(q.employeeId), description: text(q.memo, 500) || null, ...totals(q), createdBy: actor.user.id,
      })
      .returning('quotationId')
      .executeTakeFirstOrThrow();
    let sort = 0;
    const rows = (quoteLines.get(q.id) ?? []).flatMap((l) => {
      const base = line(l, ++sort);
      return base ? [{ ...base, quotationId, isPromotion: !!l.promotion }] : [];
    });
    if (rows.length) await trx.insertInto('quotationLine').values(rows).execute();
  }

  /* ---------- Công cụ dụng cụ khai báo đầu kỳ ---------- */
  const usages = groupBy(read(`SELECT SupplyID supplyId, OrganizationUnitID unitId, Quantity quantity FROM SUIncrementDetailDepartment ORDER BY SupplyID, SortOrder`), (r) => r.supplyId as string);
  const allocations = groupBy(read(`SELECT SupplyID supplyId, ObjectID objectId, AllocationRate rate, CostAccount account, ExpenseItemID expenseId FROM SUIncrementDetailAllocation ORDER BY SupplyID, SortOrder`), (r) => r.supplyId as string);
  const departments = new Map((await trx.selectFrom('catalogEntry').select(['code', 'name']).where('kind', '=', 'DEPARTMENT').execute()).map((r) => [r.code, r.name]));
  const details = groupBy(read(`SELECT SupplyID supplyId, Description description, NumberNo serialNo FROM SUIncrementDetail ORDER BY SupplyID, SortOrder`), (r) => r.supplyId as string);
  const sources = groupBy(read(`SELECT SupplyID supplyId, JournalMemo memo, DebitAccount debit, CreditAccount credit FROM SUIncrementDetailSource ORDER BY SupplyID, SortOrder`), (r) => r.supplyId as string);
  const toolNo = uniqueCodes();
  const toolCode = uniqueCodes();
  const tools = read(`SELECT SupplyID id, SupplyCode code, SupplyName name, RefNo no, CONVERT(char(10), RefDate, 23) date, Unit unit, Quantity quantity, UnitPrice unitPrice, Amount amount, AllocationTime periods, RemainingAllocationTime remaining,
    AllocatedAmount allocated, TermlyAllocationAmount periodAmount, SupplyCategoryID categoryId, AllocationAccount account, SupplyGroup groupName, ReasonIncrement reason, SuspendAllocate suspend FROM SUIncrement ORDER BY RefDate, RefNo, SupplyCode`).map((t) => {
    const unitCode = (unitId: unknown) => (unitId ? (departmentOf.get(unitId as string) ?? '') : '');
    return {
      docNo: toolNo(text(t.no, 45) || 'GTCC'), recordDate: t.date as string, toolCode: toolCode(text(t.code, 45)), toolName: text(t.name) || text(t.code, 50), toolType: (t.categoryId && toolTypeOf.get(t.categoryId)) || null,
      groupName: text(t.groupName) || null, reason: text(t.reason, 500) || null, unit: text(t.unit, 50), quantity: num(t.quantity), unitPrice: num(t.unitPrice), amount: money(num(t.amount)), periods: Math.max(Math.round(num(t.periods)), 1),
      periodAmount: money(num(t.periodAmount)), pendingAccount: account(t.account) || null, stopAllocation: !!t.suspend, isOpening: true, openingAllocated: money(num(t.allocated)), openingRemainingPeriods: Math.max(Math.round(num(t.remaining)), 0),
      usages: JSON.stringify((usages.get(t.id) ?? []).map((u, i) => ({ id: `u${i + 1}`, departmentCode: unitCode(u.unitId), departmentName: departments.get(unitCode(u.unitId)) ?? '', quantity: num(u.quantity) }))),
      allocations: JSON.stringify((allocations.get(t.id) ?? []).map((a, i) => ({ id: `a${i + 1}`, objectCode: unitCode(a.objectId), objectName: departments.get(unitCode(a.objectId)) ?? '', rate: num(a.rate), expenseAccount: account(a.account), expenseItem: (a.expenseId && expenseOf.get(a.expenseId)) || '' }))),
      descriptions: JSON.stringify((details.get(t.id) ?? []).map((d, i) => ({ id: `d${i + 1}`, description: text(d.description, 500), serialNo: text(d.serialNo, 100) }))),
      sources: JSON.stringify((sources.get(t.id) ?? []).map((s, i) => ({ id: `s${i + 1}`, voucherDate: '', voucherNo: '', description: text(s.memo, 500), debitAccount: account(s.debit), creditAccount: account(s.credit), amount: 0 }))),
      createdBy: actor.user.id,
    };
  });
  for (const part of chunks(tools, 500)) await trx.insertInto('tool').values(part).execute();

  /** Số đơn đã cấp theo mã đơn của MISA để nối công nợ đầu kỳ; mã đơn, dòng đơn để nối chứng từ và bút toán. */
  return {
    purchaseOrderNo: new Map(purchaseOrders.map((o, i) => [o.id as string, poRows[i]!.orderNo])),
    salesOrderNo: new Map(salesOrders.map((o, i) => [o.id as string, soRows[i]!.orderNo])),
    purchaseOrderIdOf: new Map(purchaseOrders.map((o, i) => [o.id as string, poIds.get(poRows[i]!.orderNo)!])),
    salesOrderIdOf: new Map(salesOrders.map((o, i) => [o.id as string, soIds.get(soRows[i]!.orderNo)!])),
    poLineOf: new Map(poLineRows.map((l, i) => [poDetailIds[i]!, { orderId: l.purchaseOrderId, lineId: poLineIds[i]! }])),
    soLineOf: new Map(soLineRows.map((l, i) => [soDetailIds[i]!, { orderId: l.salesOrderId, lineId: soLineIds[i]! }])),
    expenseOf,
  };
}
