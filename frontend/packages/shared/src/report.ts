/**
 * Báo cáo ở Bán hàng → Báo cáo (Công nợ, Bán hàng, Đơn đặt hàng) và Mua hàng → Báo cáo (Công nợ, Mua hàng), bám theo
 * ảnh MISA ngày 10/12/2026.
 * Tính từ chứng từ, không có bảng riêng. Tiền VND.
 */
import type { ID, ISODate } from './common';
import type { DebtDocKind } from './debt';

export type ReceivableReportId =
  | 'summary'
  | 'detail'
  | 'invoice'
  | 'items'
  | 'overdue'
  | 'beforeDue'
  | 'aging'
  | 'agingDetail'
  | 'confirmation'
  | 'notice'
  | 'payments'
  | 'groupSummary'
  | 'paymentDates';

/** Nhóm "Bán hàng". */
export type SalesReportId = 'salesSummary' | 'salesDetail' | 'salesJournal' | 'salesLedger' | 'salesSpec' | 'stockOut';

/** Nhóm "Đơn đặt hàng". */
export type OrderReportId = 'orderProgress' | 'orderProfit' | 'orderStock' | 'orderProgressDetail' | 'orderProfitDetail';

/** Mua hàng, nhóm "Công nợ" (TK 331). */
export type PayableReportId =
  | 'payableSummary'
  | 'payableDetail'
  | 'payableInvoice'
  | 'payableAging'
  | 'payableItems'
  | 'payableAgingDetail'
  | 'payableConfirmation';

/** Mua hàng, nhóm "Mua hàng". */
export type PurchaseReportId = 'purchaseSummary' | 'purchaseDetail' | 'purchaseSpec' | 'purchaseJournal' | 'purchaseOrderProgress';

/** Kho → Báo cáo, theo ảnh MISA ngày 11/12/2026. */
export type StockReportId =
  | 'stockSummary'
  | 'stockByGroup'
  | 'stockMatrix'
  | 'stockS10'
  | 'stockDetail'
  | 'stockLotLedger'
  | 'stockByReceipt'
  | 'stockTransferLog'
  | 'stockBranch'
  | 'stockUninvoiced'
  | 'stockCard'
  | 'productionProgress'
  | 'productionIssue';

/** Công cụ dụng cụ → Báo cáo, theo ảnh MISA ngày 11/12/2026. */
export type ToolReportId = 'toolAllocation' | 'toolAllocationYear' | 'toolLedger' | 'toolDecrease' | 'toolByDepartment' | 'toolGroupByDepartment';

/** Quỹ và Ngân hàng → Báo cáo, theo ảnh MISA ngày 11/12/2026; `cashierLedger` là sổ quỹ của nhóm "Thủ quỹ". */
export type CashReportId = 'cashLedger' | 'cashForecast' | 'cashFlow' | 'bankLedger' | 'bankBalances' | 'cashierLedger';

/** Báo cáo → Thủ kho, theo ảnh MISA ngày 11/12/2026. Chỉ có số lượng. */
export type KeeperReportId = 'keeperSummary' | 'keeperLotSummary' | 'keeperCard' | 'keeperLotLedger';

/** Báo cáo → Ngân sách, theo ảnh MISA ngày 11/12/2026. */
export type BudgetReportId = 'budgetRevenueByTime' | 'budgetRevenueByUnit' | 'budgetCostByTime' | 'budgetCostByUnit' | 'budgetByTime' | 'budgetByUnit';

/** Báo cáo → Báo cáo tài chính, theo ảnh MISA ngày 11/12/2026. */
export type FinancialReportId =
  | 'trialBalanceManagement'
  | 'trialBalance'
  | 'balanceSheet'
  | 'balanceSheetInterim'
  | 'incomeStatement'
  | 'incomeStatementInterim'
  | 'cashStatement'
  | 'cashStatementIndirect'
  | 'cashStatementInterim'
  | 'stateObligations'
  | 'financialNotes';

/** Báo cáo → Báo cáo phân tích, theo ảnh MISA ngày 11/12/2026. */
export type AnalysisReportId =
  | 'resultByTime'
  | 'salesByYear'
  | 'salesCompare'
  | 'revenueByUnit'
  | 'resultByUnit'
  | 'costByUnit'
  | 'revenueByTime'
  | 'costByTime'
  | 'revenueByItem';

/** Báo cáo → Tổng hợp → Sổ cái, Nhật ký, theo ảnh MISA ngày 11/12/2026. */
export type LedgerReportId =
  | 'accountLedger'
  | 'sourceSummaryDebit'
  | 'sourceSummaryCredit'
  | 'nominalLedger'
  | 'ctgsLedger'
  | 'ctgsRegister'
  | 'journalLedger'
  | 'generalJournal'
  | 'receiptJournal'
  | 'paymentJournal'
  | 'accountTurnover'
  | 'statCodeSummary'
  | 'unbookedVouchers';

/** Báo cáo → Tổng hợp → Chi phí, lãi lỗ. */
export type CostReportId =
  | 'unitProfit'
  | 'unitProfitDetail'
  | 'expenseSummary'
  | 'expenseByUnitItem'
  | 'expenseLines'
  | 'workExpense'
  | 'workLedger'
  | 'prepaidStatus'
  | 'prepaidAllocation';

/** Báo cáo → Tổng hợp → Sổ công nợ. */
export type DebtBookReportId = 'employeeWorkDetail' | 'employeeSummary' | 'objectLedger' | 'partnerPaymentLedger' | 'foreignPaymentLedger';

/** Báo cáo → Báo cáo đối chiếu. */
export type ReconcileReportId =
  | 'purchaseCostAllocation'
  | 'purchaseCostCheck'
  | 'payableMatch'
  | 'receivableMatch'
  | 'purchaseInvoiceCheck'
  | 'taxLedgerCheck'
  | 'stockLedgerCheck'
  | 'assemblyCheck'
  | 'stockKeeperCheck'
  | 'assetLedgerCheck'
  | 'toolLedgerCheck'
  | 'costPeriodCheck'
  | 'ledgerCauseCheck'
  | 'unpostedVouchers';

/** Loại chứng từ gốc của bút toán sổ cái. */
export type JournalType = 'BHCTT' | 'CTNB' | 'GBC' | 'GBN' | 'HBBTL' | 'MHCTT' | 'PBCC' | 'PC' | 'PNK' | 'PT' | 'PXK' | 'TLHM' | 'BTCN';

/** Mã BHCTT, GBC, HBBTL và TK kèm theo lấy từ ảnh MISA; còn lại `[GIẢ ĐỊNH]`. */
export const JOURNAL_TYPES: { code: JournalType; name: string; debit: string; credit: string }[] = [
  { code: 'BHCTT', name: 'Bán hàng chưa thu tiền', debit: '131', credit: '' },
  { code: 'BTCN', name: 'Bù trừ công nợ', debit: '331', credit: '131' },
  { code: 'CTNB', name: 'Chuyển tiền nội bộ', debit: '', credit: '' },
  { code: 'GBC', name: 'Giấy báo Có', debit: '112', credit: '' },
  { code: 'GBN', name: 'Giấy báo Nợ', debit: '', credit: '112' },
  { code: 'HBBTL', name: 'Hàng bán bị trả lại', debit: '5212', credit: '' },
  { code: 'MHCTT', name: 'Mua hàng chưa thanh toán', debit: '', credit: '331' },
  { code: 'PBCC', name: 'Phân bổ công cụ dụng cụ', debit: '', credit: '' },
  { code: 'PC', name: 'Phiếu chi', debit: '', credit: '111' },
  { code: 'PNK', name: 'Phiếu nhập kho', debit: '', credit: '' },
  { code: 'PT', name: 'Phiếu thu', debit: '111', credit: '' },
  { code: 'PXK', name: 'Phiếu xuất kho', debit: '', credit: '' },
  { code: 'TLHM', name: 'Trả lại hàng mua', debit: '331', credit: '' },
];

export type ReportId = ReconcileReportId | DebtBookReportId | CostReportId | LedgerReportId | BudgetReportId | KeeperReportId | AnalysisReportId | FinancialReportId | CashReportId | ReceivableReportId | SalesReportId | OrderReportId | PayableReportId | PurchaseReportId | StockReportId | ToolReportId;

export interface ReportParams {
  from: ISODate;
  /** Báo cáo chốt số tại một ngày thì chỉ dùng `to`. */
  to: ISODate;
  /** Khách hàng (báo cáo bán) hoặc nhà cung cấp (báo cáo mua); rỗng = tất cả. */
  partnerIds: ID[];
  /** Mã nhóm khách hàng, nhà cung cấp (gồm cả nhóm con); rỗng = tất cả. */
  groupCode: string;
  /** "Thống kê theo", giá trị tùy báo cáo. */
  statBy: string;
  /** Chỉ lấy khách hàng có số dư hoặc phát sinh trong kỳ. */
  onlyActive: boolean;
  /** Không hiển thị khách hàng có số dư cuối kỳ bằng 0. */
  hideZero: boolean;
  /** Cộng gộp các bút toán giống nhau (hoặc tiền thuế, chiết khấu của các mặt hàng). */
  merge: boolean;
  /** Mốc ngày chia tuổi nợ, tăng dần; MISA mặc định 30, 60, 90, 120. */
  ranges: number[];
  noticeDate: ISODate;
  /** Rỗng = tất cả mặt hàng. */
  itemIds: ID[];
  /** "Nhóm VTHH" (gồm cả nhóm con); rỗng = tất cả. */
  categoryCode: string;
  /** Nhân viên bán hàng hoặc mua hàng; rỗng = tất cả. */
  employeeId: ID | '';
  /** Công nợ phải trả: cộng gộp các bút toán thuế giống nhau. */
  mergeTax: boolean;
  /** Mã kho được chọn; rỗng = tất cả. */
  warehouseCodes: string[];
  /** Mã nhóm VTHH được tích (gồm cả nhóm con); rỗng = tất cả. */
  categoryPicks: string[];
  /** Chứng từ bán hoặc đơn đặt hàng được tích chọn; rỗng = tất cả trong kỳ. */
  docIds: ID[];
  /** Sổ nhật ký: chỉ hóa đơn chưa thu tiền. */
  unpaidOnly: boolean;
  /** Tổng hợp xuất kho: cộng gộp mặt hàng cùng ĐVT dù khác đơn giá. */
  mergeItems: boolean;
  /** Tình hình đơn hàng: chỉ tính phần đã giao đến cuối kỳ. */
  doneToPeriodEnd: boolean;
  /** Tồn kho và đặt hàng: bỏ đơn "Hoàn thành". */
  skipCompleted: boolean;
  /** Loại CCDC (gồm cả loại con); rỗng = tất cả. */
  toolTypeId: ID | '';
  /** Mã đơn vị sử dụng CCDC (gồm cả đơn vị con); rỗng = tất cả. */
  departmentCodes: string[];
  /** Bảng phân bổ CCDC: bỏ CCDC đã hết giá trị trước kỳ. */
  skipUsedUp: boolean;
  /** Loại tiền; rỗng = tổng hợp. */
  currency: string;
  /** Tài khoản tiền gửi của báo cáo ngân hàng. */
  accountNo: string;
  /** Tài khoản tiền mặt được tích; rỗng = tất cả. */
  accountCodes: string[];
  /** Tài khoản ngân hàng; rỗng = tất cả. */
  bankAccountId: ID | '';
  /** Sổ quỹ, sổ tiền gửi: trong một ngày xếp theo thứ tự lập thay vì thu trước chi sau. */
  sortByCreated: boolean;
  /** Bảng cân đối tài khoản: hiện đến bậc tài khoản này. */
  accountLevel: number;
  /** Bảng cân đối tài khoản: hiện số dư cả hai bên của TK công nợ. */
  bothSides: boolean;
  /** Bảng cân đối kế toán: các báo cáo lập kèm. */
  statements: FinancialReportId[];
  /** Tên giám đốc ghi ở phần ký. */
  director: string;
  /** "Xem theo kỳ" của các báo cáo phân tích theo thời gian. */
  timeStep: 'month' | 'quarter' | 'year';
  /** "Bậc KMCP": hiện khoản mục chi phí đến bậc này. */
  expenseLevel: number;
  /** Thêm cột tỷ trọng của từng đơn vị. */
  showRatio: boolean;
  /** "So sánh với n năm trước". */
  compareYears: number;
  /** Loại chứng từ được tích; rỗng = tất cả (bảng tổng hợp chứng từ gốc lấy một loại). */
  docTypes: string[];
  /** Mã thống kê được tích; rỗng = tất cả. */
  statCodes: string[];
  /** Nhật ký - Sổ cái: thêm cột số hóa đơn. */
  showInvoice: boolean;
  /** Sổ nhật ký chung: dòng lũy kế kỳ trước chuyển sang. */
  showCarried: boolean;
  /** Bảng tổng hợp phát sinh: gộp TK đối ứng về TK tổng hợp. */
  parentCounter: boolean;
  /** Mã khoản mục chi phí được tích (gồm khoản mục con); rỗng = tất cả. */
  expenseItemCodes: string[];
  /** Công trình, đơn hàng, hợp đồng hoặc đối tượng THCP được tích (theo "Thống kê theo"). */
  workCodes: string[];
  /** Chỉ lấy chi phí đã ghi đơn vị sử dụng. */
  unitKnownOnly: boolean;
  /** Báo cáo đối chiếu: chỉ hiện các dòng chênh lệch (hoặc chứng từ chưa phân bổ hết). */
  onlyDiff: boolean;
}

export type ReportCellType = 'text' | 'number' | 'date' | 'quantity';

export interface ReportColumn {
  key: string;
  title: string;
  /** Tiêu đề tầng trên, các cột liền nhau cùng `group` được gộp. */
  group?: string;
  type?: ReportCellType;
  width?: number;
  /** Cộng ở dòng nhóm và dòng tổng. */
  sum?: boolean;
  /** Canh giữa (cột "Mã số", "Thuyết minh" của mẫu in). */
  center?: boolean;
  /** Số 0 để trống cho dễ đọc. */
  blankZero?: boolean;
  /** Số âm hiện trong ngoặc, màu đỏ (như MISA). */
  parens?: boolean;
  /** Cột số luôn hiện đúng số chữ số thập phân này (mặc định hiện đến 3 số, bỏ số 0 thừa). */
  decimals?: number;
  /** Cột chữ dài: bản in nhiều cột vẫn chừa đủ rộng. */
  long?: boolean;
  /** Ô bấm mở chứng từ gốc của dòng. */
  link?: boolean;
  /** Ô "Xem chi tiết" mở bảng `ReportRow.detail`. */
  detail?: boolean;
}

/** Bảng nhỏ hiện trong hộp thoại khi bấm "Xem chi tiết" của một dòng. */
export interface ReportDetail {
  title: string;
  columns: ReportColumn[];
  rows: ReportRow[];
}

export interface ReportRow {
  id: string;
  cells: Record<string, string | number | null>;
  doc?: {
    kind: DebtDocKind | 'salesOrder' | 'purchaseOrder' | 'stockSales' | 'stockReceipt' | 'stockIssue' | 'stockTransfer' | 'tool' | 'bankTransfer';
    id: ID;
    /** Phiếu thu, chi: loại phiếu để mở đúng form. */
    cash?: { kind: 'receipt' | 'payment'; method: 'cash' | 'bank' };
  };
  /** Chi tiết của dòng (xem `ReportColumn.detail`). */
  detail?: ReportDetail;
  /** Dòng in đậm (số dư đầu kỳ). */
  strong?: boolean;
  /** Mẫu in: chữ nghiêng. */
  italic?: boolean;
  /** Dòng tiêu đề nhóm chiếm cả chiều ngang bảng (mẫu in). */
  banner?: string;
  /** Mẫu in: `label` chiếm `labelSpan` cột đầu, các cột sau hiện số như thường. */
  label?: string;
  labelSpan?: number;
}

export interface ReportGroup {
  id: string;
  /** Không có tiêu đề thì không hiện dòng nhóm. */
  title?: string;
  rows: ReportRow[];
  /** Số ghi đè ở dòng cộng (tồn cuối không cộng dồn được); chỉ dùng khi không lọc cột. */
  totals?: Record<string, number>;
  /** Cấp nhóm trên (ví dụ kho), hiện một dòng có số trước nhóm đầu tiên của nó. */
  parent?: ReportParent;
}

export interface ReportParent {
  /** Duy nhất trong cả bảng, kể cả giữa các cấp. */
  id: string;
  title: string;
  totals?: Record<string, number>;
  /** Cấp cao hơn nữa (kho → mặt hàng → số lô). */
  parent?: ReportParent;
}

export interface TableReport {
  kind: 'table';
  columns: ReportColumn[];
  groups: ReportGroup[];
  /** Ghi chú dưới tiêu đề. */
  note?: string;
  /** Dòng phụ đề thay cho dòng mặc định. */
  subtitle?: string;
  /** Tiêu đề thay cho tên báo cáo (đổi theo tham số). */
  title?: string;
  /** Số ghi đè ở dòng tổng, như `ReportGroup.totals`. */
  totals?: Record<string, number>;
  /** Cảnh báo hiện trên màn hình, không in. */
  warning?: string;
}

export interface ReportCustomer {
  id: ID;
  code: string;
  name: string;
  address: string;
  taxCode: string;
  phone: string;
  contactName: string;
}

/** Một trang "Biên bản đối chiếu và xác nhận công nợ". */
export interface ConfirmationSheet {
  /** true = biên bản công nợ phải trả: `customer` là nhà cung cấp. */
  payable?: boolean;
  customer: ReportCustomer;
  opening: number;
  fromSales: number;
  otherIncrease: number;
  paid: number;
  paymentDiscount: number;
  otherDecrease: number;
  closing: number;
  yearIncrease: number;
  yearDecrease: number;
  overdue: number;
}

/** Một trang "Thông báo công nợ". */
export interface NoticeSheet {
  customer: ReportCustomer;
  opening: number;
  closing: number;
  rows: { id: string; date: ISODate; voucherNo: string; description: string; amount: number; balance: number; doc?: ReportRow['doc'] }[];
  noDue: number;
  notDue: number;
  /** Quá hạn theo từng khoảng ngày. */
  overdue: number[];
}

/** Một đoạn chữ trong mẫu in (thuyết minh báo cáo tài chính). */
export type PaperLine = string | { text: string; bold?: boolean };

export interface PaperTable {
  caption?: string;
  /** Các đoạn chữ đứng trước bảng; không có cột thì chỉ có chữ. */
  lines?: PaperLine[];
  columns: ReportColumn[];
  /** Hàng ký hiệu cột (A, B, C, 1, 2, 3) dưới tiêu đề. */
  letters?: string[];
  rows: ReportRow[];
  /** Bản in bắt đầu bảng này ở trang mới. */
  newPage?: boolean;
}

/** Một trang của báo cáo dạng mẫu in (sổ S35-DN, tổng hợp xuất kho, chi tiết đơn đặt hàng). */
export interface PaperSheet {
  id: string;
  /** "Mẫu số" ở góc phải đầu trang. */
  formCode?: { code: string; basis: string[] };
  title: string;
  subtitle: string;
  heading?: string;
  tables: PaperTable[];
  /** Dòng ghi chú dưới bảng. */
  notes?: string[];
  /** Dòng "Ngày ... tháng ... năm" trên phần ký; mẫu có "Mẫu số" luôn có. */
  signDate?: boolean;
  signs: string[];
  /** Thay dòng "Ngày ..... tháng ..... năm" để trống. */
  signDateText?: string;
  /** Tên dưới ô ký, cùng thứ tự với `signs`. */
  signerNames?: string[];
  /** Chú thích trong ô ký, mặc định "(Ký, họ tên)". */
  signHint?: string;
  /** Dòng cuối trang, sau phần ký. */
  footer?: string[];
  /** Ví dụ "Đơn vị tính: VND", nằm bên phải trên bảng. */
  unit?: string;
  /** In khổ dọc. */
  portrait?: boolean;
}

export type ReportResult =
  | TableReport
  | { kind: 'confirmation'; sheets: ConfirmationSheet[] }
  | { kind: 'notice'; sheets: NoticeSheet[] }
  | { kind: 'paper'; sheets: PaperSheet[]; warning?: string };

/** Nhãn các khoảng ngày theo mốc, ví dụ [30,60] → "0-30 ngày", "31-60 ngày", "Trên 60 ngày". */
export function rangeLabels(ranges: number[], first: 0 | 1): string[] {
  return [...ranges.map((limit, i) => `${i === 0 ? first : ranges[i - 1]! + 1}-${limit} ngày`), `Trên ${ranges[ranges.length - 1]} ngày`];
}

/** Một dòng chọn trong hộp tham số báo cáo (`level` = bậc trong cây). */
export interface ReportPick {
  id: ID;
  code: string;
  name: string;
  level: number;
}

type CodeName = { id: ID; code: string; name: string };

/** Danh sách cho hộp "Tham số" của các báo cáo. */
export interface ReportOptions {
  ledgerAccounts: ReportPick[];
  expenseAccounts: ReportPick[];
  expenseItems: ReportPick[];
  projects: ReportPick[];
  contracts: (CodeName & { signDate: string; contractType: string })[];
  costObjects: CodeName[];
  workOrders: { id: ID; orderNo: string; orderDate: ISODate; customerName: string }[];
  assetAccounts: ReportPick[];
  inventoryAccounts: ReportPick[];
  toolAccounts: CodeName[];
  taxAccounts: CodeName[];
  costPeriods: { id: ID; fromDate: string; toDate: string; name: string }[];
  debtAccounts: (ReportPick & { kind: string })[];
  employeeAccounts: (ReportPick & { kind: string })[];
  employeePicks: (CodeName & { unit: string })[];
  debtObjects: (CodeName & { address: string; taxCode: string; kinds: string[] })[];
  statCodes: CodeName[];
  journalTypes: { id: string; code: string; name: string; debit: string; credit: string }[];
  cashAccounts: ReportPick[];
  bankLedgerAccounts: ReportPick[];
  bankAccounts: { value: ID; label: string }[];
  currencies: string[];
  departments: ReportPick[];
  toolTypes: { id: ID; name: string; level: number }[];
  tools: CodeName[];
  customers: (CodeName & { address: string })[];
  suppliers: (CodeName & { address: string })[];
  groups: { code: string; name: string }[];
  items: CodeName[];
  categories: { code: string; name: string }[];
  categoryTree: ReportPick[];
  warehouses: CodeName[];
  employees: { id: ID; name: string }[];
  vouchers: {
    id: ID;
    postingDate: ISODate;
    voucherDate: ISODate;
    voucherNo: string;
    invoiceNo: string;
    customerCode: string;
    customerName: string;
    description: string;
    total: number;
    employeeName: string;
    groupName: string;
  }[];
  orders: { id: ID; orderDate: ISODate; orderNo: string; description: string; customerName: string }[];
}
