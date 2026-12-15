import { levelOf, type FunctionKey, type ReportId, type Role } from '@foodland/shared';

/**
 * Quyền xem từng báo cáo, cùng cách lọc với danh sách báo cáo ở giao diện (quyền của phân hệ, cộng quyền của các
 * phân hệ mà báo cáo lấy số). Một mã nằm ở hai phân hệ (dự báo dòng tiền, dòng tiền) thì một trong hai là đủ.
 */
const BOOKS: FunctionKey[] = ['cash', 'bank', 'receivables', 'payables', 'stock', 'tools'];

const RULES: [FunctionKey[], string][] = [
  [BOOKS, 'trialBalanceManagement trialBalance balanceSheet incomeStatement stateObligations cashStatement cashStatementIndirect financialNotes balanceSheetInterim incomeStatementInterim cashStatementInterim accountLedger sourceSummaryCredit sourceSummaryDebit nominalLedger ctgsLedger ctgsRegister journalLedger generalJournal receiptJournal paymentJournal accountTurnover statCodeSummary unbookedVouchers unitProfit unitProfitDetail expenseSummary expenseByUnitItem expenseLines workExpense workLedger prepaidStatus prepaidAllocation employeeWorkDetail employeeSummary objectLedger partnerPaymentLedger foreignPaymentLedger purchaseCostAllocation purchaseCostCheck payableMatch receivableMatch purchaseInvoiceCheck taxLedgerCheck stockLedgerCheck assemblyCheck stockKeeperCheck assetLedgerCheck toolLedgerCheck costPeriodCheck ledgerCauseCheck unpostedVouchers resultByTime revenueByUnit resultByUnit costByUnit revenueByTime costByTime budgetRevenueByTime budgetRevenueByUnit budgetCostByTime budgetCostByUnit budgetByTime budgetByUnit'],
  [['receivables'], 'salesByYear salesCompare revenueByItem summary detail invoice items overdue beforeDue aging agingDetail confirmation notice payments groupSummary paymentDates salesSummary salesDetail salesJournal salesLedger salesSpec stockOut orderProgress orderProfit orderStock orderProgressDetail orderProfitDetail'],
  [['cash'], 'cashLedger cashierLedger'],
  [['cash', 'bank', 'receivables', 'payables'], 'cashForecast'],
  [['cash', 'bank'], 'cashFlow'],
  [['bank'], 'bankLedger bankBalances'],
  [['payables'], 'payableSummary payableDetail payableInvoice payableAging payableItems payableAgingDetail payableConfirmation purchaseSummary purchaseDetail purchaseSpec purchaseJournal purchaseOrderProgress'],
  [['stock'], 'stockSummary stockByGroup stockMatrix stockS10 stockDetail stockLotLedger productionProgress productionIssue stockByReceipt stockTransferLog stockBranch stockUninvoiced stockCard keeperSummary keeperLotSummary keeperCard keeperLotLedger'],
  [['tools'], 'toolAllocation toolAllocationYear toolLedger toolDecrease toolByDepartment toolGroupByDepartment'],
];

const NEEDS = new Map<string, FunctionKey[]>(RULES.flatMap(([needs, ids]) => ids.split(' ').map((id): [string, FunctionKey[]] => [id, needs])));

export const isReportId = (id: string): id is ReportId => NEEDS.has(id);
export const canSeeReport = (role: Role, id: ReportId) => NEEDS.get(id)!.every((fn) => levelOf(role, fn) !== 'none');
export const canSeeAnyReport = (role: Role) => BOOKS.some((fn) => levelOf(role, fn) !== 'none');
