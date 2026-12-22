import type { ReactElement } from 'react';
import { AccountsPage } from '@/features/catalog/accounts';
import { AutoPostingsPage } from '@/features/catalog/auto-postings';
import { BankAccountsPage } from '@/features/catalog/bank-accounts';
import { BanksPage } from '@/features/catalog/banks';
import { WarehousesPage } from '@/features/catalog/warehouses';
import { CashFlowItemsPage } from '@/features/catalog/cash-flow-items';
import { CurrenciesPage } from '@/features/catalog/currencies';
import { InvoiceTemplatesPage } from '@/features/catalog/invoice-templates';
import { PaymentFormsPage } from '@/features/catalog/payment-forms';
import { PaymentTermsPage } from '@/features/catalog/payment-terms';
import { StatCodesPage } from '@/features/catalog/stat-codes';
import { ResourceTaxPage, SpecialTaxPage } from '@/features/catalog/tax-rates';
import { ClosingAccountsPage } from '@/features/catalog/closing-accounts';
import { CustomersPage } from '@/features/catalog/customers';
import { DefaultAccountsPage } from '@/features/catalog/default-accounts';
import { DepartmentsPage } from '@/features/catalog/departments';
import { EmployeesPage } from '@/features/catalog/employees';
import { ExpenseItemsPage } from '@/features/catalog/expense-items';
import { ItemCategoriesPage } from '@/features/catalog/item-categories';
import { ItemsPage } from '@/features/catalog/items';
import { PartnerGroupsPage } from '@/features/catalog/partner-groups';
import { SuppliersPage } from '@/features/catalog/suppliers';
import { UnitsPage } from '@/features/catalog/units';
import { DashboardPage } from '@/features/analytics/dashboard';
import { ReportsPage } from '@/features/reporting/reports';
import { SalesStatsPage } from '@/features/analytics/sales-stats';
import { FinanceAnalysisPage } from '@/features/analytics/finance-analysis';
import { StaffStatsPage } from '@/features/analytics/staff-stats';
import { ArrivalsPage } from '@/features/delivery/arrivals';
import {
  DeliveryBoardPage,
  DeliveryMapPage,
  DriverPage,
  ShipmentsPage,
} from '@/features/delivery/shipments';
import { StockPage } from '@/features/inventory/stock';
import { StockCountsPage } from '@/features/inventory/stock-counts';
import { StockVouchersPage } from '@/features/inventory/stock-vouchers';
import { TransfersPage } from '@/features/inventory/transfers';
import { WaitingPage } from '@/features/inventory/waiting';
import { PurchaseOrdersPage } from '@/features/purchasing/purchase-orders';
import { PurchaseReturnsPage } from '@/features/purchasing/purchase-returns';
import { QuotationsPage } from '@/features/sales/quotations';
import { SalesOrdersPage } from '@/features/sales/sales-orders';
import { SalesReturnsPage } from '@/features/sales/sales-returns';
import { OffsetScreen } from '@/features/accounting/debt-offsets';
import { DebtPage } from '@/features/accounting/debts';
import { OpeningBalancesPage } from '@/features/accounting/opening-balances';
import { CashCountsPage } from '@/features/cash/cash-counts';
import { CashPage } from '@/features/cash/cash-vouchers';
import { ToolTypesPage } from '@/features/ccdc/tool-types';
import {
  CostAllocationsPage,
  ToolDecreasesPage,
  ToolIncreasesPage,
  ToolLedgerPage,
  ToolStocktakesPage,
} from '@/features/ccdc/tools';
import { PurchaseVouchersPage } from '@/features/purchasing/purchase-vouchers';
import { SalesVouchersPage } from '@/features/sales/sales-vouchers';
import { AccountPage } from '@/features/system/account';
import { AuditLogPage } from '@/features/system/audit-log';
import { PeriodPage } from '@/features/system/period';
import { UsersPage } from '@/features/system/users';
import { COMPANY_NAME } from './config';
import { RolesRoute } from './pages/RolesRoute';

/**
 * Trang thật đã dựng, theo đường dẫn trong nav.tsx.
 * Đường dẫn nào chưa có ở đây sẽ hiện PlaceholderPage.
 * Khi dựng thêm chức năng: export trang từ index.ts của feature rồi đăng ký ở đây.
 */
export const featureRoutes: Record<string, ReactElement> = {
  '/so-du-ban-dau': <OpeningBalancesPage />,
  '/tai-khoan': <AccountPage />,
  '/he-thong/quan-ly-nguoi-dung': <UsersPage />,
  '/he-thong/vai-tro-va-quyen': <RolesRoute />,
  '/he-thong/khoa-so': <PeriodPage />,
  '/he-thong/nhat-ky-truy-cap': <AuditLogPage />,
  '/giao-nhan/giam-sat': <DeliveryBoardPage />,
  '/giao-nhan/ban-do': <DeliveryMapPage />,
  '/giao-nhan/nguoi-giao': <DriverPage />,
  '/giao-nhan/don-di': <ShipmentsPage />,
  '/giao-nhan/hang-ve': <ArrivalsPage />,
  '/kho/ton-kho': <StockPage />,
  '/kho/kiem-ke': <StockCountsPage />,
  '/kho/danh-sach-kho': <WarehousesPage />,
  '/kho/nhap-xuat-kho': <StockVouchersPage />,
  '/kho/chuyen-kho': <TransfersPage />,
  '/ban-lam-viec/tong-quan': <DashboardPage />,
  '/ban-lam-viec/thong-ke-ban-hang': <SalesStatsPage />,
  '/ban-lam-viec/phan-tich-tai-chinh': <FinanceAnalysisPage />,
  '/ban-lam-viec/nhan-vien-ban-hang': <StaffStatsPage />,
  '/kho/cho-hang-ve': <WaitingPage />,
  '/ban-hang/bao-gia': <QuotationsPage />,
  '/ban-hang/don-dat-hang': <SalesOrdersPage />,
  '/ban-hang/tra-lai-hang-ban': <SalesReturnsPage />,
  '/quy/thu-chi-tien': <CashPage />,
  '/quy/kiem-ke': <CashCountsPage />,
  '/quy/bao-cao': <ReportsPage companyName={COMPANY_NAME} modules={['cash']} />,
  '/ngan-hang/bao-cao': <ReportsPage companyName={COMPANY_NAME} modules={['bank']} />,
  '/cong-cu-dung-cu/bao-cao': <ReportsPage companyName={COMPANY_NAME} modules={['tools']} />,
  '/cong-cu-dung-cu/so-theo-doi': <ToolLedgerPage />,
  '/cong-cu-dung-cu/ghi-tang': <ToolIncreasesPage />,
  '/cong-cu-dung-cu/phan-bo-chi-phi': <CostAllocationsPage />,
  '/cong-cu-dung-cu/ghi-giam': <ToolDecreasesPage />,
  '/cong-cu-dung-cu/kiem-ke': <ToolStocktakesPage />,
  '/cong-cu-dung-cu/loai-cong-cu-dung-cu': <ToolTypesPage />,
  '/ngan-hang/thu-chi-tien': <CashPage method="bank" />,
  '/ban-hang/cong-no': <DebtPage kind="receivable" />,
  '/ban-hang/doi-tru-chung-tu': <OffsetScreen kind="receivable" mode="offset" />,
  '/ban-hang/doi-tru-chung-tu-nhieu-doi-tuong': <OffsetScreen kind="receivable" mode="multi" />,
  '/ban-hang/bo-doi-tru': <OffsetScreen kind="receivable" mode="unoffset" />,
  '/ban-hang/bu-tru-cong-no': <OffsetScreen kind="receivable" mode="netting" />,
  '/ban-hang/dot-thu-no': <OffsetScreen kind="receivable" mode="drive" />,
  '/ban-hang/bao-cao': <ReportsPage companyName={COMPANY_NAME} modules={['sales']} />,
  '/mua-hang/bao-cao': <ReportsPage companyName={COMPANY_NAME} modules={['purchase']} />,
  '/kho/bao-cao': <ReportsPage companyName={COMPANY_NAME} modules={['warehouse']} />,
  '/bao-cao': (
    <ReportsPage
      companyName={COMPANY_NAME}
      modules={[
        'finance',
        'analysis',
        'cash',
        'bank',
        'sales',
        'purchase',
        'warehouse',
        'tools',
        'general',
        'cashier',
        'keeper',
        'budget',
        'reconcile',
      ]}
    />
  ),
  '/mua-hang/cong-no': <DebtPage kind="payable" />,
  '/mua-hang/doi-tru-chung-tu': <OffsetScreen kind="payable" mode="offset" />,
  '/mua-hang/doi-tru-chung-tu-nhieu-doi-tuong': <OffsetScreen kind="payable" mode="multi" />,
  '/mua-hang/bo-doi-tru': <OffsetScreen kind="payable" mode="unoffset" />,
  '/mua-hang/bu-tru-cong-no': <OffsetScreen kind="payable" mode="netting" />,
  '/ban-hang/ban-hang': <SalesVouchersPage />,
  '/mua-hang/don-mua-hang': <PurchaseOrdersPage />,
  '/mua-hang/mua-hang-hoa-dich-vu': <PurchaseVouchersPage />,
  '/mua-hang/tra-lai-hang-mua': <PurchaseReturnsPage />,
  '/danh-muc/he-thong-tai-khoan': <AccountsPage />,
  '/danh-muc/tai-khoan-ket-chuyen': <ClosingAccountsPage />,
  '/danh-muc/tai-khoan-ngam-dinh': <DefaultAccountsPage />,
  '/danh-muc/dinh-khoan-tu-dong': <AutoPostingsPage />,
  '/danh-muc/khoan-muc-chi-phi': <ExpenseItemsPage />,
  '/danh-muc/ngan-hang': <BanksPage />,
  '/danh-muc/tai-khoan-ngan-hang': <BankAccountsPage />,
  '/danh-muc/dieu-khoan-thanh-toan': <PaymentTermsPage />,
  '/danh-muc/muc-thu-chi': <CashFlowItemsPage />,
  '/danh-muc/ma-thong-ke': <StatCodesPage />,
  '/danh-muc/bieu-thue-tieu-thu-dac-biet': <SpecialTaxPage />,
  '/danh-muc/bieu-thue-tai-nguyen': <ResourceTaxPage />,
  '/danh-muc/loai-tien': <CurrenciesPage />,
  '/danh-muc/hinh-thuc-thanh-toan': <PaymentFormsPage />,
  '/danh-muc/mau-so-hoa-don': <InvoiceTemplatesPage />,
  '/danh-muc/vat-tu-hang-hoa': <ItemsPage />,
  '/danh-muc/nhom-vat-tu-hang-hoa-dich-vu': <ItemCategoriesPage />,
  '/danh-muc/don-vi-tinh': <UnitsPage />,
  '/danh-muc/nhan-vien': <EmployeesPage />,
  '/danh-muc/co-cau-to-chuc': <DepartmentsPage />,
  '/danh-muc/khach-hang': <CustomersPage />,
  '/danh-muc/nha-cung-cap': <SuppliersPage />,
  '/danh-muc/nhom-khach-hang-nha-cung-cap': <PartnerGroupsPage />,
};
