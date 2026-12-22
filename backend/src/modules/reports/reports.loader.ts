import { Injectable } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type {
  CashFlowItem,
  CashMethod,
  DebtKind,
  Department,
  ExpenseItem,
  ItemCategory,
  PartnerGroup,
  StatCode,
  StockIssue,
  ToolType,
} from '@foodland/shared';
import type { Actor } from '@/common/auth-context';
import { dataVersion } from '@/common/data-version';
import { ownCustomersOf, ownDocsOf } from '@/common/ownership';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';
import { CatalogService } from '../catalog/catalog.service';
import { StockQueryService } from '../inventory/stock-query.service';
import { StockTransfersService } from '../inventory/stock-transfers.service';
import { StockVouchersService } from '../inventory/stock-vouchers.service';
import { CashVouchersService } from '../ledger/cash-vouchers.service';
import { DebtsService } from '../ledger/debts.service';
import { AccountsService } from '../masterdata/accounts.service';
import { BankAccountsService } from '../masterdata/bank-accounts.service';
import { CurrenciesService } from '../masterdata/currencies.service';
import { ItemsService } from '../masterdata/items.service';
import { WarehousesService } from '../masterdata/warehouses.service';
import { ObjectsService } from '../objects/objects.service';
import { OpeningService } from '../opening/opening.service';
import { PurchaseOrdersService } from '../purchasing/purchase-orders.service';
import { PurchaseReturnsService } from '../purchasing/purchase-returns.service';
import { PurchaseVouchersService } from '../purchasing/purchase-vouchers.service';
import { SalesOrdersService } from '../sales/sales-orders.service';
import { SalesReturnsService } from '../sales/sales-returns.service';
import { SalesVouchersService } from '../sales/sales-vouchers.service';
import { loadAllocations, loadDecreases, loadTools } from '../tools/tools.data';
import { ToolVouchersService } from '../tools/tool-vouchers.service';
import type { DeliveryRecord, GlRow, Snapshot, StockRecord } from './engine/source';

/** Khoảng ngày "tất cả". */
const ALL = { from: '1900-01-01', to: '2999-12-31' };
const n = (v: unknown) => Number(v ?? 0);
const s = (v: unknown) => (v == null ? '' : String(v));
const id = (v: unknown) => (v == null ? null : String(v));

type Raw = Record<string, unknown>;

/** Khoảng ngày chứng từ cần nạp, và ngày cuối để tìm lần bán gần nhất của khách. */
export interface SalesWindow {
  from: string;
  to: string;
  lastTo: string;
}

/**
 * Nạp toàn bộ dữ liệu cho một yêu cầu báo cáo. [GIẢ ĐỊNH] Quy mô nội bộ (khoảng 20 người dùng) nên tính trong bộ nhớ;
 * dữ liệu nhiều năm làm báo cáo chậm thì chuyển từng báo cáo sang truy vấn SQL.
 */
@Injectable()
export class ReportsLoader {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly catalog: CatalogService,
    private readonly stockQuery: StockQueryService,
    private readonly stockTransfers: StockTransfersService,
    private readonly stockVouchers: StockVouchersService,
    private readonly cash: CashVouchersService,
    private readonly debtsService: DebtsService,
    private readonly accounts: AccountsService,
    private readonly bankAccounts: BankAccountsService,
    private readonly currencies: CurrenciesService,
    private readonly items: ItemsService,
    private readonly warehouses: WarehousesService,
    private readonly objects: ObjectsService,
    private readonly opening: OpeningService,
    private readonly purchaseOrders: PurchaseOrdersService,
    private readonly purchaseReturns: PurchaseReturnsService,
    private readonly purchaseVouchers: PurchaseVouchersService,
    private readonly salesOrders: SalesOrdersService,
    private readonly salesReturns: SalesReturnsService,
    private readonly salesVouchers: SalesVouchersService,
    private readonly toolVouchers: ToolVouchersService,
  ) {}

  private async query(statement: RawBuilder<unknown>): Promise<Raw[]> {
    return (await (statement as RawBuilder<Raw>).execute(this.db.withoutPlugins())).rows;
  }

  private async ids(statement: RawBuilder<unknown>) {
    return (await this.query(statement)).map((r) => String(r.id));
  }

  private gl(): Promise<GlRow[]> {
    return this.query(sql`
      SELECT g.ref_type, g.ref_id::text, g.posting_date::text AS date, g.doc_date::text AS doc_date, g.doc_no, g.description, g.debit_account, g.credit_account, g.amount::text, g.currency_code,
             g.account_object_id::text AS partner_id, g.department, g.expense_item, g.stat_code, g.cash_flow_item, g.project, so.order_no, g.sales_contract_no, g.purchase_contract_no, g.cost_object
      FROM general_ledger g LEFT JOIN sales_order so ON so.sales_order_id = g.sales_order_id
      ORDER BY g.posting_date, g.gl_id`).then((rows) =>
      rows.map((r) => ({
        refType: s(r.ref_type), refId: s(r.ref_id), date: s(r.date), docDate: s(r.doc_date), docNo: s(r.doc_no), description: s(r.description), debit: s(r.debit_account), credit: s(r.credit_account),
        amount: n(r.amount), currency: s(r.currency_code), partnerId: id(r.partner_id), unit: s(r.department), expenseItem: s(r.expense_item), statCode: s(r.stat_code), cashItem: s(r.cash_flow_item),
        project: s(r.project), salesOrderNo: s(r.order_no), salesContract: s(r.sales_contract_no), purchaseContract: s(r.purchase_contract_no), costObject: s(r.cost_object),
      })),
    );
  }

  /** Cùng cách dựng với view `v_inventory_ledger`, thêm mã lớp nhập (lô) và chứng từ gốc. */
  private stockRecords(): Promise<StockRecord[]> {
    return this.query(sql`
      SELECT 'STOCK_RECEIPT' AS ref_type, sr.stock_receipt_id::text AS ref_id, l.line_id::text AS line_id, sr.posting_date::text AS date, sr.doc_date::text AS voucher_date, sr.doc_no, sr.receipt_type AS doc_kind,
             NULL AS sales_voucher_id, sr.sales_return_id::text, sr.purchase_voucher_id::text, NULL AS purchase_return_id, sr.transfer_issue_id::text, l.item_id::text, w.warehouse_code,
             l.main_quantity::text AS in_quantity, '0' AS out_quantity, l.amount::text AS in_value, l.vat_amount::text AS in_vat, '0' AS out_value, l.main_unit_cost::text AS price, l.line_id::text AS lot_id, l.lot_no, l.expiry_date::text, l.debit_account, l.credit_account
      FROM stock_receipt_line l JOIN stock_receipt sr ON sr.stock_receipt_id = l.stock_receipt_id AND sr.is_posted JOIN warehouse w ON w.warehouse_id = l.warehouse_id
      UNION ALL
      SELECT 'STOCK_ISSUE', si.stock_issue_id::text, il.line_id::text, si.posting_date::text, si.doc_date::text, si.doc_no, si.issue_type,
             si.sales_voucher_id::text, NULL, NULL, si.purchase_return_id::text, NULL, il.item_id::text, w.warehouse_code,
             '0', a.quantity::text, '0', '0', a.amount::text, a.unit_cost::text, r.line_id::text, r.lot_no, r.expiry_date::text, il.debit_account, il.credit_account
      FROM stock_issue_allocation a JOIN stock_issue_line il ON il.line_id = a.stock_issue_line_id JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id AND si.is_posted
           JOIN stock_receipt_line r ON r.line_id = a.stock_receipt_line_id JOIN warehouse w ON w.warehouse_id = il.warehouse_id
      UNION ALL
      SELECT 'STOCK_ISSUE', si.stock_issue_id::text, il.line_id::text, si.posting_date::text, si.doc_date::text, si.doc_no, si.issue_type,
             si.sales_voucher_id::text, NULL, NULL, si.purchase_return_id::text, NULL, il.item_id::text, w.warehouse_code,
             '0', (il.main_quantity - COALESCE(a.used, 0))::text, '0', '0', ROUND((il.main_quantity - COALESCE(a.used, 0)) * il.main_unit_cost, 2)::text, il.main_unit_cost::text, NULL, NULL, NULL, il.debit_account, il.credit_account
      FROM stock_issue_line il JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id AND si.is_posted JOIN warehouse w ON w.warehouse_id = il.warehouse_id
           LEFT JOIN (SELECT stock_issue_line_id, SUM(quantity) AS used FROM stock_issue_allocation GROUP BY stock_issue_line_id) a ON a.stock_issue_line_id = il.line_id
      WHERE il.main_quantity > COALESCE(a.used, 0)`).then((rows) =>
      rows.map((r) => ({
        refType: s(r.ref_type) as StockRecord['refType'], refId: s(r.ref_id), lineId: s(r.line_id), date: s(r.date), voucherDate: s(r.voucher_date), docNo: s(r.doc_no), docKind: n(r.doc_kind),
        salesVoucherId: id(r.sales_voucher_id), salesReturnId: id(r.sales_return_id), purchaseVoucherId: id(r.purchase_voucher_id), purchaseReturnId: id(r.purchase_return_id), transferIssueId: id(r.transfer_issue_id),
        itemId: s(r.item_id), warehouseCode: s(r.warehouse_code), inQuantity: n(r.in_quantity), outQuantity: n(r.out_quantity), inValue: n(r.in_value), inVat: n(r.in_vat), outValue: n(r.out_value), price: n(r.price),
        lotId: id(r.lot_id), lotNo: s(r.lot_no), expiryDate: id(r.expiry_date), debitAccount: s(r.debit_account), creditAccount: s(r.credit_account),
      })),
    );
  }

  private issues(records: StockRecord[]): Promise<StockIssue[]> {
    return this.query(sql`
      SELECT il.line_id::text AS id, si.account_object_id::text AS customer_id, sv.account_object_id::text AS sales_customer, COALESCE(il.sale_unit_price, 0)::text AS sale_price, svl.sales_order_line_id::text
      FROM stock_issue_line il JOIN stock_issue si ON si.stock_issue_id = il.stock_issue_id
           LEFT JOIN sales_voucher sv ON sv.sales_voucher_id = si.sales_voucher_id
           LEFT JOIN sales_voucher_line svl ON svl.line_id = il.sales_voucher_line_id`).then((rows) => {
      const info = new Map(rows.map((r) => [s(r.id), r]));
      return records
        .filter((r) => r.refType === 'STOCK_ISSUE')
        .map((r, index): StockIssue => {
          const line = info.get(r.lineId);
          return {
            id: `${r.lineId}-${index}`, itemId: r.itemId, docNo: r.docNo, date: r.date, warehouseCode: r.warehouseCode, lotId: r.lotId, customerId: s(line?.customer_id ?? line?.sales_customer),
            quantity: r.outQuantity, salePrice: n(line?.sale_price), salesOrderLineId: id(line?.sales_order_line_id),
            ...(r.docKind === 5 ? { isPurchaseReturn: true } : r.docKind === 3 ? { kind: 'transfer' as const } : r.docKind === 1 ? {} : { kind: 'other' as const }),
          };
        });
    });
  }

  private async offsets() {
    const rows = await this.query(sql`
      SELECT o.offset_id::text, o.kind, o.account_object_id::text AS partner_id, o.offset_date::text, l.line_id::text, l.payment_doc_id, l.payment_kind, l.payment_date::text, l.payment_no,
             l.debt_doc_id, l.debt_kind, l.debt_date::text, l.debt_no, l.invoice_no, l.amount::text
      FROM debt_offset o JOIN debt_offset_line l ON l.offset_id = o.offset_id ORDER BY o.offset_id, l.line_id`);
    const map = new Map<string, Snapshot['offsets'][number]>();
    for (const r of rows) {
      const key = s(r.offset_id);
      const offset = map.get(key) ?? { id: key, kind: r.kind === 'RECEIVABLE' ? ('receivable' as const) : ('payable' as const), partnerId: s(r.partner_id), offsetDate: s(r.offset_date), lines: [] };
      offset.lines.push({
        id: s(r.line_id), paymentDocId: s(r.payment_doc_id), paymentKind: r.payment_kind as never, paymentDate: s(r.payment_date), paymentNo: s(r.payment_no),
        debtDocId: s(r.debt_doc_id), debtKind: r.debt_kind as never, debtDate: s(r.debt_date), debtNo: s(r.debt_no), invoiceNo: s(r.invoice_no), amount: n(r.amount),
      });
      map.set(key, offset);
    }
    return [...map.values()];
  }

  private async nettings(): Promise<Snapshot['nettings']> {
    const heads = await this.query(sql`
      SELECT t.netting_id::text AS id, t.voucher_no, t.account_object_id::text AS partner_id, c.object_code, c.object_name, t.doc_date::text AS date, t.description, t.amount::text
      FROM debt_netting t JOIN account_object c ON c.account_object_id = t.account_object_id`);
    const lines = await this.query(sql`SELECT netting_id::text, side, doc_id, doc_kind, doc_date::text, doc_no, invoice_no, amount::text FROM debt_netting_line ORDER BY line_id`);
    const linesOf = (netting: string, side: string) =>
      lines.filter((l) => s(l.netting_id) === netting && l.side === side).map((l) => ({ docId: s(l.doc_id), docKind: l.doc_kind as never, docDate: s(l.doc_date), docNo: s(l.doc_no), invoiceNo: s(l.invoice_no), amount: n(l.amount) }));
    return heads.map((h) => ({
      id: s(h.id), voucherNo: s(h.voucher_no), partnerId: s(h.partner_id), partnerCode: s(h.object_code), partnerName: s(h.object_name), date: s(h.date), description: s(h.description),
      amount: n(h.amount), receivables: linesOf(s(h.id), 'R'), payables: linesOf(s(h.id), 'P'),
    }));
  }

  private async deliveries() {
    const rows = await this.query(sql`
      SELECT sales_voucher_id::text AS id, to_char(shipped_at, 'YYYY-MM-DD"T"HH24:MI') AS shipped_at, to_char(delivered_at, 'YYYY-MM-DD"T"HH24:MI') AS delivered_at, deliverer, note, confirmed_by FROM delivery_record`);
    return new Map(rows.map((r): [string, DeliveryRecord] => [s(r.id), { shippedAt: id(r.shipped_at), deliveredAt: id(r.delivered_at), deliverer: s(r.deliverer), note: s(r.note), confirmedBy: s(r.confirmed_by) }]));
  }

  /**
   * Nạp dữ liệu mất vài giây nên dùng chung cho các yêu cầu: nhiều yêu cầu cùng lúc (một trang thống kê gọi 5 API) chỉ nạp một lần,
   * và bản đã nạp dùng lại tới khi có yêu cầu ghi dữ liệu nào xong (hoặc quá 60 giây, phòng khi dữ liệu đổi ngoài API).
   * Công thức chỉ đọc bản sao (`structuredClone` ở các "kho" trong `engine/source.ts`) nên dùng chung an toàn.
   */
  private readonly cache = new Map<string, { version: number; at: number; snapshot: Promise<Snapshot> }>();

  private cached(kind: string, actor: Actor, build: () => Promise<Snapshot>): Promise<Snapshot> {
    const key = [kind, ownDocsOf(actor) ?? '*', ownCustomersOf(actor) ?? '*', actor.role.viewPersonal, actor.user.fullName].join('|');
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit && hit.version === dataVersion() && now - hit.at < 60_000) return hit.snapshot;
    for (const [k, v] of this.cache) if (now - v.at >= 60_000 || v.version !== dataVersion()) this.cache.delete(k);
    // Mỗi kỳ xem là một bản riêng nên giới hạn số bản giữ lại, bỏ bản cũ nhất.
    while (this.cache.size >= 12) this.cache.delete(this.cache.keys().next().value as string);
    const entry = { version: dataVersion(), at: now, snapshot: build() };
    // Nạp lỗi thì không giữ lại để lần sau thử lại.
    entry.snapshot.catch(() => this.cache.delete(key));
    this.cache.set(key, entry);
    return entry.snapshot;
  }

  load(actor: Actor): Promise<Snapshot> {
    return this.cached('all', actor, () => this.loadAll(actor));
  }

  /**
   * Bản nạp nhẹ cho Thống kê bán hàng: chỉ danh mục khách, hàng, nhóm và chứng từ bán, trả lại, giao nhận
   * (công thức trong `salesAnalyticsDb.ts` không dùng gì khác). Chứng từ chỉ nạp trong `window` (kỳ xem và kỳ so sánh), nên dữ liệu
   * nhiều năm không làm chậm thêm; ngày bán đầu, cuối của từng khách lấy bằng một truy vấn tổng hợp.
   */
  loadSales(actor: Actor, window: SalesWindow): Promise<Snapshot> {
    return this.cached(`sales|${window.from}|${window.to}|${window.lastTo}`, actor, () => this.salesPart(actor, window));
  }

  /** Ngày hạch toán của một chứng từ bán, để mở các dòng hàng của đúng chứng từ mà không nạp cả lịch sử. */
  async voucherDay(voucherId: string): Promise<string | null> {
    if (!/^\d+$/.test(voucherId)) return null;
    const rows = await this.query(sql`SELECT COALESCE(posting_date, (extra->>'postingDate')::date)::text AS d FROM sales_voucher WHERE sales_voucher_id = ${voucherId}`);
    return rows[0] ? s(rows[0].d) : null;
  }

  private async salesDates(own: string | null, lastTo: string) {
    const rows = await this.query(sql`
      SELECT v.account_object_id::text AS id, MIN(v.d)::text AS first, MAX(v.d) FILTER (WHERE v.d <= ${lastTo}::date)::text AS last
      FROM (SELECT account_object_id, COALESCE(posting_date, (extra->>'postingDate')::date) AS d FROM sales_voucher sv
            WHERE account_object_id IS NOT NULL ${own ? sql`AND created_by = ${own}` : sql``}
              AND EXISTS (SELECT 1 FROM sales_voucher_line l WHERE l.sales_voucher_id = sv.sales_voucher_id)) v
      JOIN account_object c ON c.account_object_id = v.account_object_id AND c.is_customer
      GROUP BY v.account_object_id`);
    const first = new Map<string, string>();
    const last = new Map<string, string>();
    for (const r of rows) {
      first.set(s(r.id), s(r.first));
      if (r.last) last.set(s(r.id), s(r.last));
    }
    return { first, last };
  }

  private async salesPart(actor: Actor, window: SalesWindow): Promise<Snapshot> {
    const own = ownDocsOf(actor);
    const range = { from: window.from, to: window.to };
    const [objects, items, itemCategories, partnerGroups, salesVouchers, salesReturns, deliveries, salesDates] = await Promise.all([
      this.objects.list(actor), this.items.list(), this.catalog.list('item-categories'), this.catalog.list('partner-groups'),
      this.salesVouchers.list(range, own), this.salesReturns.list(range, own), this.deliveries(), this.salesDates(own, window.lastTo),
    ]);
    return { objects, items, itemCategories, partnerGroups, salesVouchers, salesReturns, deliveries, salesDates } as unknown as Snapshot;
  }

  /** Bản nạp cho Bàn làm việc: số liệu bán hàng, dòng tiền quỹ và ngân hàng, công nợ, tồn kho (không cần sổ cái và các chứng từ khác). */
  loadDashboard(actor: Actor, window: SalesWindow): Promise<Snapshot> {
    return this.cached(`dashboard|${window.from}|${window.to}|${window.lastTo}`, actor, async () => {
      const [sales, cashRows] = await Promise.all([this.salesPart(actor, window), this.cash.ledger(ALL.to)]);
      return {
        ...sales,
        cashRows,
        debts: (kind: DebtKind, asOf: string) => this.debtsService.list(kind, asOf),
        cashBalance: (method: CashMethod, asOf?: string, bankAccountId?: string | null) => this.cash.balance(method, asOf, bankAccountId),
        stockOverview: (codes: string[], from: string, to: string) => this.stockQuery.overview(codes, from, to),
      } as unknown as Snapshot;
    });
  }

  private async loadAll(actor: Actor): Promise<Snapshot> {
    const list = async <T>(slug: string) => (await this.catalog.list(slug)) as unknown as T[];
    const cashIds = await this.ids(sql`SELECT cash_voucher_id::text AS id FROM cash_voucher WHERE doc_type <> 'INTERNAL_TRANSFER' AND is_posted`);
    const transferIds = await this.ids(sql`SELECT cash_voucher_id::text AS id FROM cash_voucher WHERE doc_type = 'INTERNAL_TRANSFER' AND is_posted`);
    const receiptIds = await this.ids(sql`SELECT stock_receipt_id::text AS id FROM stock_receipt WHERE receipt_type IN (2, 3, 5) AND is_posted`);
    const issueIds = await this.ids(sql`SELECT stock_issue_id::text AS id FROM stock_issue WHERE issue_type = 4 AND is_posted`);
    const receiverRows = await this.query(sql`SELECT v.purchase_voucher_id::text AS id, u.user_code FROM purchase_voucher v JOIN app_user u ON u.user_id = v.created_by`);
    const stockRecords = await this.stockRecords();
    const [first, ...rest] = actor.user.fullName.trim().split(/\s+/).reverse();

    const [accounts, objects, items, warehouses, bankAccounts, currencies] = await Promise.all([
      this.accounts.list(), this.objects.list(actor), this.items.list(), this.warehouses.list(), this.bankAccounts.list(), this.currencies.list(),
    ]);
    const [departments, expenseItems, itemCategories, partnerGroups, cashFlowItems, statCodes, toolTypes] = await Promise.all([
      list<Department>('departments'), list<ExpenseItem>('expense-items'), list<ItemCategory>('item-categories'), list<PartnerGroup>('partner-groups'), list<CashFlowItem>('cash-flow-items'), list<StatCode>('stat-codes'), list<ToolType>('tool-types'),
    ]);
    const [opening, cashVouchers, cashRows, bankTransfers] = await Promise.all([
      this.opening.overview(), this.cash['load'](this.db, cashIds), this.cash.ledger(ALL.to), this.cash['loadTransfers'](this.db, transferIds),
    ]);
    const [salesVouchers, salesReturns, salesOrders, purchaseOrders, purchaseVouchers, purchaseReturns] = await Promise.all([
      this.salesVouchers.list(ALL, ownDocsOf(actor)), this.salesReturns.list(ALL, ownDocsOf(actor)), this.salesOrders.list(ALL, ownDocsOf(actor)), this.purchaseOrders['load'](this.db, ALL), this.purchaseVouchers.list(ALL), this.purchaseReturns.list(ALL),
    ]);
    const [receipts, issueDocs, transfers, lots, issues] = await Promise.all([
      this.stockVouchers['loadReceipts'](this.db, receiptIds), this.stockVouchers['loadIssues'](this.db, issueIds), this.stockTransfers['load'](this.db, ALL), this.stockQuery.lots(null), this.issues(stockRecords),
    ]);
    const [offsets, nettings, tools, costVouchers, toolDecreases, toolStocktakes, deliveries, gl] = await Promise.all([
      this.offsets(), this.nettings(), loadTools(this.db), loadAllocations(this.db), loadDecreases(this.db), this.toolVouchers.stocktakes(), this.deliveries(), this.gl(),
    ]);

    return {
      userName: { lastName: rest.reverse().join(' '), firstName: first ?? '' },
      accounts, objects, items, warehouses, bankAccounts, currencies, expenseItems,
      // Cơ cấu tổ chức chưa khai báo: công thức vẫn cần một đơn vị gốc (đơn vị ảo, không ghi vào CSDL).
      departments: departments.some((d) => !d.parentId) ? departments : [{ id: '0', code: 'FL', name: 'FoodlandJSC', parentId: null, isActive: true, description: '' } as unknown as Department, ...departments], itemCategories, partnerGroups, cashFlowItems, statCodes, opening,
      cashVouchers, cashRows, bankTransfers, salesVouchers, salesReturns, salesOrders, purchaseOrders, purchaseVouchers, purchaseReturns, receipts, issueDocs, transfers,
      lots, issues, offsets, nettings, toolTypes, tools, costVouchers, toolDecreases, toolStocktakes, deliveries,
      receivers: new Map(receiverRows.map((r) => [s(r.id), s(r.user_code)])),
      gl, stockRecords,
      debts: (kind: DebtKind, asOf: string) => this.debtsService.list(kind, asOf),
      cashBalance: (method: CashMethod, asOf?: string, bankAccountId?: string | null) => this.cash.balance(method, asOf, bankAccountId),
      stockOverview: (codes: string[], from: string, to: string) => this.stockQuery.overview(codes, from, to),
      // Các service trả DTO khai kiểu lỏng hơn (chuỗi thay cho hợp kiểu) nên ép một lần ở đây.
    } as unknown as Snapshot;
  }
}
