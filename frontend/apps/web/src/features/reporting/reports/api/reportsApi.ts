import type { AnalysisReportId, BudgetReportId, CashReportId, CostReportId, DebtBookReportId, KeeperReportId, LedgerReportId, FinancialReportId, OrderReportId, PayableReportId, PurchaseReportId, ReceivableReportId, ReconcileReportId, ReportId, ReportParams, ReportResult, SalesReportId, StockReportId, ToolReportId } from '@foodland/shared';
import { analysisReportsDb } from '@/mocks/analysisReportsDb';
import { budgetReportsDb } from '@/mocks/budgetReportsDb';
import { keeperReportsDb } from '@/mocks/keeperReportsDb';
import { ledgerReportsDb } from '@/mocks/ledgerReportsDb';
import { cashReportsDb } from '@/mocks/cashReportsDb';
import { costReportsDb } from '@/mocks/costReportsDb';
import { debtBookReportsDb } from '@/mocks/debtBookReportsDb';
import { financialReportsDb } from '@/mocks/financialReportsDb';
import { orderReportsDb } from '@/mocks/orderReportsDb';
import { payableReportsDb } from '@/mocks/payableReportsDb';
import { purchaseReportsDb } from '@/mocks/purchaseReportsDb';
import { receivableReportsDb } from '@/mocks/receivableReportsDb';
import { reconcileReportsDb } from '@/mocks/reconcileReportsDb';
import { reportOptionsDb, type ReportOptions } from '@/mocks/reportOptionsDb';
import { salesReportsDb } from '@/mocks/salesReportsDb';
import { stockReportsDb } from '@/mocks/stockReportsDb';
import { toolReportsDb } from '@/mocks/toolReportsDb';

export type { ReportOptions };

const SALES: ReportId[] = ['salesSummary', 'salesDetail', 'salesJournal', 'salesLedger', 'salesSpec', 'stockOut'] satisfies SalesReportId[];
const ORDERS: ReportId[] = ['orderProgress', 'orderProfit', 'orderStock', 'orderProgressDetail', 'orderProfitDetail'] satisfies OrderReportId[];
const PURCHASES: ReportId[] = ['purchaseSummary', 'purchaseDetail', 'purchaseSpec', 'purchaseJournal', 'purchaseOrderProgress'] satisfies PurchaseReportId[];
const PAYABLES: ReportId[] = [
  'payableSummary',
  'payableDetail',
  'payableInvoice',
  'payableAging',
  'payableItems',
  'payableAgingDetail',
  'payableConfirmation',
] satisfies PayableReportId[];

const STOCKS: ReportId[] = [
  'stockSummary',
  'stockByGroup',
  'stockMatrix',
  'stockS10',
  'stockDetail',
  'stockLotLedger',
  'stockByReceipt',
  'stockTransferLog',
  'stockBranch',
  'stockUninvoiced',
  'stockCard',
  'productionProgress',
  'productionIssue',
] satisfies StockReportId[];

const TOOLS: ReportId[] = ['toolAllocation', 'toolAllocationYear', 'toolLedger', 'toolDecrease', 'toolByDepartment', 'toolGroupByDepartment'] satisfies ToolReportId[];

const CASH: ReportId[] = ['cashLedger', 'cashForecast', 'cashFlow', 'bankLedger', 'bankBalances', 'cashierLedger'] satisfies CashReportId[];

const KEEPERS: ReportId[] = ['keeperSummary', 'keeperLotSummary', 'keeperCard', 'keeperLotLedger'] satisfies KeeperReportId[];

const BUDGETS: ReportId[] = [
  'budgetRevenueByTime',
  'budgetRevenueByUnit',
  'budgetCostByTime',
  'budgetCostByUnit',
  'budgetByTime',
  'budgetByUnit',
] satisfies BudgetReportId[];

const LEDGERS: ReportId[] = [
  'accountLedger',
  'sourceSummaryDebit',
  'sourceSummaryCredit',
  'nominalLedger',
  'ctgsLedger',
  'ctgsRegister',
  'journalLedger',
  'generalJournal',
  'receiptJournal',
  'paymentJournal',
  'accountTurnover',
  'statCodeSummary',
  'unbookedVouchers',
] satisfies LedgerReportId[];

const COSTS: ReportId[] = [
  'unitProfit',
  'unitProfitDetail',
  'expenseSummary',
  'expenseByUnitItem',
  'expenseLines',
  'workExpense',
  'workLedger',
  'prepaidStatus',
  'prepaidAllocation',
] satisfies CostReportId[];

const DEBT_BOOKS: ReportId[] = ['employeeWorkDetail', 'employeeSummary', 'objectLedger', 'partnerPaymentLedger', 'foreignPaymentLedger'] satisfies DebtBookReportId[];

const RECONCILES: ReportId[] = [
  'purchaseCostAllocation',
  'purchaseCostCheck',
  'payableMatch',
  'receivableMatch',
  'purchaseInvoiceCheck',
  'taxLedgerCheck',
  'stockLedgerCheck',
  'assemblyCheck',
  'stockKeeperCheck',
  'assetLedgerCheck',
  'toolLedgerCheck',
  'costPeriodCheck',
  'ledgerCauseCheck',
  'unpostedVouchers',
] satisfies ReconcileReportId[];

const FINANCIALS: ReportId[] = [
  'trialBalanceManagement',
  'trialBalance',
  'balanceSheet',
  'balanceSheetInterim',
  'incomeStatement',
  'incomeStatementInterim',
  'cashStatement',
  'cashStatementIndirect',
  'cashStatementInterim',
  'stateObligations',
  'financialNotes',
] satisfies FinancialReportId[];

const ANALYSES: ReportId[] = [
  'resultByTime',
  'salesByYear',
  'salesCompare',
  'revenueByUnit',
  'resultByUnit',
  'costByUnit',
  'revenueByTime',
  'costByTime',
  'revenueByItem',
] satisfies AnalysisReportId[];

export const reportsApi = {
  run: (id: ReportId, params: ReportParams): Promise<ReportResult> => {
    if (LEDGERS.includes(id)) return ledgerReportsDb.run(id as LedgerReportId, params);
    if (COSTS.includes(id)) return costReportsDb.run(id as CostReportId, params);
    if (DEBT_BOOKS.includes(id)) return debtBookReportsDb.run(id as DebtBookReportId, params);
    if (RECONCILES.includes(id)) return reconcileReportsDb.run(id as ReconcileReportId, params);
    if (BUDGETS.includes(id)) return budgetReportsDb.run(id as BudgetReportId, params);
    if (KEEPERS.includes(id)) return keeperReportsDb.run(id as KeeperReportId, params);
    if (ANALYSES.includes(id)) return analysisReportsDb.run(id as AnalysisReportId, params);
    if (FINANCIALS.includes(id)) return financialReportsDb.run(id as FinancialReportId, params);
    if (CASH.includes(id)) return cashReportsDb.run(id as CashReportId, params);
    if (TOOLS.includes(id)) return toolReportsDb.run(id as ToolReportId, params);
    if (STOCKS.includes(id)) return stockReportsDb.run(id as StockReportId, params);
    if (SALES.includes(id)) return salesReportsDb.run(id as SalesReportId, params);
    if (ORDERS.includes(id)) return orderReportsDb.run(id as OrderReportId, params);
    if (PURCHASES.includes(id)) return purchaseReportsDb.run(id as PurchaseReportId, params);
    if (PAYABLES.includes(id)) return payableReportsDb.run(id as PayableReportId, params);
    return receivableReportsDb.run(id as ReceivableReportId, params);
  },
  options: (): Promise<ReportOptions> => reportOptionsDb.options(),
};
