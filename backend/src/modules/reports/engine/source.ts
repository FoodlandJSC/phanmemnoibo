/**
 * Nguồn dữ liệu của các công thức báo cáo, thống kê, bàn làm việc. Mỗi yêu cầu nạp dữ liệu thật một lần
 * (`reports.loader.ts`) vào `snapshot`; các "kho" bên dưới chỉ đọc từ đó.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type Account,
  type AccountObject,
  type BankTransfer,
  type CashFlowItem,
  type CashKind,
  type CashListRow,
  type CashMethod,
  type CashVoucher,
  type CompanyBankAccount,
  type CostAllocationVoucher,
  type Currency,
  type DebtKind,
  type DebtNetting,
  type DebtOffset,
  type DebtRow,
  type Department,
  type ExpenseItem,
  type ID,
  type ISODate,
  type ItemCategory,
  type ItemRow,
  type OpeningOverview,
  type PartnerGroup,
  type PartnerOpening,
  type PurchaseOrder,
  type PurchaseReturn,
  type PurchaseVoucher,
  type SalesOrder,
  type SalesReturn,
  type SalesVoucher,
  type StatCode,
  type StockIssue,
  type StockIssueDoc,
  type StockLot,
  type StockReceipt,
  type StockRow,
  type StockTransfer,
  type Tool,
  type ToolDecreaseVoucher,
  type ToolStocktake,
  type ToolType,
  type Warehouse,
} from '@foodland/shared';
import dayjs from './lib/dayjs';
import { ISO_DATE } from './lib/format';

export interface DeliveryRecord {
  shippedAt: string | null;
  deliveredAt: string | null;
  deliverer: string;
  note: string;
  confirmedBy: string;
}

/** Một dòng bảng `general_ledger`, kèm thông tin chứng từ mà sổ cái không lưu. */
export interface GlRow {
  refType: string;
  refId: ID;
  date: ISODate;
  docDate: ISODate;
  docNo: string;
  description: string;
  debit: string;
  credit: string;
  amount: number;
  currency: string;
  partnerId: ID | null;
  unit: string;
  expenseItem: string;
  statCode: string;
  cashItem: string;
  project: string;
  salesOrderNo: string;
  salesContract: string;
  purchaseContract: string;
  costObject: string;
}

/** Một dòng sổ kho (dòng phiếu nhập, hoặc phần phân bổ của dòng phiếu xuất). */
export interface StockRecord {
  refType: 'STOCK_RECEIPT' | 'STOCK_ISSUE';
  refId: ID;
  lineId: ID;
  date: ISODate;
  voucherDate: ISODate;
  docNo: string;
  /** `receipt_type` hoặc `issue_type`. */
  docKind: number;
  salesVoucherId: ID | null;
  salesReturnId: ID | null;
  purchaseVoucherId: ID | null;
  purchaseReturnId: ID | null;
  /** Phiếu xuất chuyển kho sinh ra dòng nhập này. */
  transferIssueId: ID | null;
  itemId: ID;
  warehouseCode: string;
  inQuantity: number;
  outQuantity: number;
  inValue: number;
  /** Thuế GTGT nằm trong `inValue` (chỉ dòng nhập). */
  inVat: number;
  outValue: number;
  price: number;
  lotId: ID | null;
  lotNo: string;
  expiryDate: ISODate | null;
  debitAccount: string;
  creditAccount: string;
}

export interface Snapshot {
  userName: { lastName: string; firstName: string } | null;
  accounts: Account[];
  objects: AccountObject[];
  items: ItemRow[];
  warehouses: Warehouse[];
  bankAccounts: CompanyBankAccount[];
  currencies: Currency[];
  departments: Department[];
  expenseItems: ExpenseItem[];
  itemCategories: ItemCategory[];
  partnerGroups: PartnerGroup[];
  cashFlowItems: CashFlowItem[];
  statCodes: StatCode[];
  opening: OpeningOverview;
  cashVouchers: CashVoucher[];
  cashRows: CashListRow[];
  bankTransfers: BankTransfer[];
  salesVouchers: SalesVoucher[];
  salesReturns: SalesReturn[];
  salesOrders: SalesOrder[];
  purchaseOrders: PurchaseOrder[];
  purchaseVouchers: PurchaseVoucher[];
  purchaseReturns: PurchaseReturn[];
  receipts: StockReceipt[];
  issueDocs: StockIssueDoc[];
  transfers: StockTransfer[];
  lots: StockLot[];
  issues: StockIssue[];
  offsets: DebtOffset[];
  nettings: DebtNetting[];
  toolTypes: ToolType[];
  tools: Tool[];
  costVouchers: CostAllocationVoucher[];
  toolDecreases: ToolDecreaseVoucher[];
  toolStocktakes: ToolStocktake[];
  deliveries: Map<ID, DeliveryRecord>;
  /** Ngày bán đầu tiên và gần nhất (đến cuối kỳ đang xem) của từng khách, tính sẵn bằng SQL để không phải nạp cả lịch sử bán. */
  salesDates?: { first: Map<ID, ISODate>; last: Map<ID, ISODate> };
  /** Người lập chứng từ mua (`purchase_voucher.created_by`). */
  receivers: Map<ID, string>;
  gl: GlRow[];
  stockRecords: StockRecord[];
  debts(kind: DebtKind, asOf: ISODate): Promise<DebtRow[]>;
  cashBalance(method: CashMethod, asOf?: ISODate, bankAccountId?: ID | null): Promise<number>;
  stockOverview(warehouseCodes: string[], from: ISODate, to: ISODate): Promise<StockRow[]>;
}

export const snapshot = new AsyncLocalStorage<Snapshot>();

export function data(): Snapshot {
  const current = snapshot.getStore();
  if (!current) throw new Error('Chưa nạp dữ liệu báo cáo.');
  return current;
}

const listOf = <K extends keyof Snapshot>(key: K) => ({ list: async () => structuredClone(data()[key]) as Snapshot[K] });

export const accountsDb = listOf('accounts');
export const accountObjectsDb = listOf('objects');
export const itemsDb = listOf('items');
export const warehousesDb = { all: () => structuredClone(data().warehouses), list: async () => structuredClone(data().warehouses) };
export const bankAccountsDb = listOf('bankAccounts');
export const departmentsDb = listOf('departments');
export const expenseItemsDb = listOf('expenseItems');
export const itemCategoriesDb = listOf('itemCategories');
export const partnerGroupsDb = listOf('partnerGroups');
export const cashFlowItemsDb = listOf('cashFlowItems');
export const statCodesDb = listOf('statCodes');
export const currenciesDb = listOf('currencies');

export const cashStore = { get vouchers() { return data().cashVouchers; } };
export const salesDatesDb = { get: () => data().salesDates ?? { first: new Map<ID, ISODate>(), last: new Map<ID, ISODate>() } };
export const salesStore = { get vouchers() { return data().salesVouchers; } };
export const salesReturnStore = { get returns() { return data().salesReturns; } };
export const salesOrderStore = { get orders() { return data().salesOrders; } };
export type StoredSalesOrder = SalesOrder;
export const purchaseStore = {
  get vouchers() { return data().purchaseVouchers; },
  get orders() { return data().purchaseOrders; },
};
export const purchaseReturnStore = { get returns() { return data().purchaseReturns; } };
export const receiptStore = { get receipts() { return data().receipts; } };
export const stockIssueStore = {
  get docs() { return data().issueDocs; },
  get transfers() { return data().transfers; },
};
export const bankTransferStore = { get transfers() { return data().bankTransfers; } };
export const debtOffsetStore = {
  get offsets() { return data().offsets; },
  get nettings() { return data().nettings; },
};
export const toolStore = {
  get types() { return data().toolTypes; },
  get tools() { return data().tools; },
  get costVouchers() { return data().costVouchers; },
  get decreases() { return data().toolDecreases; },
  get stocktakes() { return data().toolStocktakes; },
};
export const deliveryStore = {
  get records() { return data().deliveries; },
  get receivers() { return data().receivers; },
};
export const openingStore = {
  get accounts() { return data().opening.accounts; },
  get banks() { return data().opening.banks; },
  get partners() { return data().opening.partners; },
  get date() { return data().opening.openingDate; },
};

/** [GIẢ ĐỊNH] Số dư đầu kỳ không có chi tiết hóa đơn ghi ngày của số dư đầu kỳ (Hệ thống → Khóa sổ). */
export interface OpeningDebtDoc {
  id: ID;
  docNo: string;
  date: ISODate;
  invoiceNo: string;
  invoiceDate: ISODate | null;
  dueDate: ISODate | null;
  amount: number;
  owed: number;
  prepaid: number;
  employeeId: ID | null;
}

/**
 * Các khoản công nợ đầu kỳ của một khách hàng, nhà cung cấp (cùng cách tính với `DebtsService`): mỗi hóa đơn một khoản,
 * phần số dư chưa có hóa đơn gom vào một khoản "OPN" để tổng luôn khớp số dư.
 */
export function partnerOpeningDocs(row: PartnerOpening): OpeningDebtDoc[] {
  const openingDate = data().opening.openingDate;
  const vendor = row.kind === 'vendor';
  const rest = (owed: number, prepaid: number): OpeningDebtDoc => ({ id: row.id, docNo: 'OPN', date: openingDate, invoiceNo: '', invoiceDate: null, dueDate: null, amount: owed, owed, prepaid, employeeId: null });
  if (row.invoices.length === 0) return [rest(vendor ? row.credit : row.debit, vendor ? row.debit : row.credit)];
  const docs = row.invoices.map((v): OpeningDebtDoc => ({ id: v.id, docNo: v.docNo, date: v.date || openingDate, invoiceNo: v.docNo, invoiceDate: v.date || null, dueDate: v.dueDate, amount: Math.max(v.amount, v.outstanding), owed: v.outstanding, prepaid: v.prepaid, employeeId: v.employeeId }));
  const net = vendor ? row.credit - row.debit : row.debit - row.credit;
  const left = net - row.invoices.reduce((sum, v) => sum + v.outstanding - v.prepaid, 0);
  if (left !== 0) docs.push(rest(Math.max(left, 0), Math.max(-left, 0)));
  return docs;
}

export const sessionUser = () => {
  const profile = data().userName;
  return profile ? { profile } : null;
};

export const inventoryDb = {
  lots: (): StockLot[] => data().lots,
  issues: (): StockIssue[] => data().issues,
};
export const debtsDb = { list: async (kind: DebtKind, asOf: ISODate) => structuredClone(await data().debts(kind, asOf)) };
export const stockDb = { overview: (warehouseCodes: string[], from: ISODate, to: ISODate) => data().stockOverview(warehouseCodes, from, to) };
export const cashDb = {
  rows: (): CashListRow[] => structuredClone(data().cashRows),
  ledger: (asOf: ISODate): CashListRow[] => data().cashRows.filter((r) => r.method === 'cash' && r.postingDate <= asOf),
  balance: (method: CashMethod, asOf?: ISODate, bankAccountId?: ID | null) => data().cashBalance(method, asOf, bankAccountId),
  flows: async (from: ISODate, to: ISODate): Promise<{ date: ISODate; kind: CashKind; amount: number }[]> =>
    data().cashRows.filter((r) => r.source !== 'bankTransfer' && r.postingDate >= from && r.postingDate <= to).map((r) => ({ date: r.postingDate, kind: r.kind, amount: r.amount })),
  numberOf: (id: ID) => data().cashVouchers.find((v) => v.id === id)?.voucherNo ?? '',
};

export interface HistoryOrder {
  id: ID;
  number: string;
  date: ISODate;
  customerId: ID;
  salesPersonId: ID;
  lines: { itemId: ID; quantity: number; revenue: number; cost: number }[];
}
/** Bản giả có lịch sử dựng sẵn để so kỳ; nay chỉ có chứng từ thật. */
export const SALES_HISTORY: HistoryOrder[] = [];
