/** Danh sách cho hộp "Tham số" của các báo cáo. */
import { computeSalesTotals, JOURNAL_TYPES, salesNumberOf } from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { accountsDb } from './accountsDb';
import { bankAccountsDb } from './bankAccountsDb';
import { clone } from './delay';
import { EXPENSE_ROOTS, expenseItemOptions, workOptions } from './costReportsDb';
import { departmentsDb } from './departmentsDb';
import { expenseItemsDb } from './expenseItemsDb';
import { itemCategoriesDb } from './itemCategoriesDb';
import { itemsDb } from './itemsDb';
import { currenciesDb, statCodesDb } from './otherCatalogsDb';
import { partnerGroupsDb } from './partnerGroupsDb';
import { salesOrderStore } from './salesOrderStore';
import { salesStore } from './salesStore';
import { toolStore } from './toolStore';
import { warehousesDb } from './warehousesDb';

const byCodeOf = <T extends { code: string }>(a: T, b: T) => a.code.localeCompare(b.code);

export const reportOptionsDb = {
  async options() {
    const [objects, groups, items, categories, departments] = await Promise.all([accountObjectsDb.list(), partnerGroupsDb.list(), itemsDb.list(), itemCategoriesDb.list(), departmentsDb.list()]);
    const [accounts, bankAccounts, currencies, statCodes] = await Promise.all([accountsDb.list(), bankAccountsDb.list(), currenciesDb.list(), statCodesDb.list()]);
    const [expenseItems, work] = await Promise.all([expenseItemsDb.list(), workOptions()]);
    const accountsUnder = (root: string) =>
      accounts.filter((a) => a.code.startsWith(root)).sort(byCodeOf).map((a) => ({ id: a.code, code: a.code, name: a.name, level: a.code.length - root.length + 1 }));
    const customers = new Map(objects.filter((o) => o.isCustomer).map((o) => [o.id, o]));
    const employees = objects.filter((o) => o.isEmployee).sort(byCodeOf);
    const employeeName = new Map(employees.map((e) => [e.id, e.name]));
    const groupName = new Map(groups.map((g) => [g.code, g.name]));
    const tree = (parentId: string | null, level: number): { id: string; code: string; name: string; level: number }[] =>
      categories.filter((c) => c.parentId === parentId).flatMap((c) => [{ id: c.code, code: c.code, name: c.name, level }, ...tree(c.id, level + 1)]);
    const nodes = <T extends { id: string; parentId: string | null }>(list: T[], parentId: string | null, level: number): { node: T; level: number }[] =>
      list.filter((x) => x.parentId === parentId).flatMap((node) => [{ node, level }, ...nodes(list, node.id, level + 1)]);
    const accountTree = nodes([...accounts].sort(byCodeOf), null, 1);
    return clone({
      // `id` là số tài khoản.
      ledgerAccounts: accountTree.map(({ node, level }) => ({ id: node.code, code: node.code, name: node.name, level })),
      // Tài khoản chi phí, `id` là số tài khoản.
      expenseAccounts: accountTree
        .filter(({ node }) => EXPENSE_ROOTS.some((root) => node.code.startsWith(root)))
        .map(({ node }) => ({ id: node.code, code: node.code, name: node.name, level: node.code.length - 2 })),
      expenseItems: expenseItemOptions(expenseItems),
      ...work,
      statCodes: [...statCodes].sort(byCodeOf).map((s) => ({ id: s.code, code: s.code, name: s.name })),
      journalTypes: JOURNAL_TYPES.map((t) => ({ id: t.code, ...t })),
      cashAccounts: accountsUnder('111'),
      bankLedgerAccounts: accountsUnder('112'),
      bankAccounts: bankAccounts.map((a) => ({ value: a.id, label: `${a.accountNumber} — ${a.bankName}` })),
      currencies: currencies.filter((c) => c.isActive).map((c) => c.code),
      // `id` là mã đơn vị vì CCDC lưu thẳng mã.
      departments: nodes(departments, null, 1).map(({ node, level }) => ({ id: node.code, code: node.code, name: node.name, level })),
      toolTypes: nodes(toolStore.types, null, 1).map(({ node, level }) => ({ id: node.id, name: node.name, level })),
      tools: [...toolStore.tools].sort(byCodeOf).map((t) => ({ id: t.id, code: t.code, name: t.name })),
      customers: [...customers.values()].sort(byCodeOf).map((o) => ({ id: o.id, code: o.code, name: o.name, address: o.address })),
      suppliers: objects
        .filter((o) => o.isVendor)
        .sort(byCodeOf)
        .map((o) => ({ id: o.id, code: o.code, name: o.name, address: o.address })),
      groups: groups.map((g) => ({ code: g.code, name: g.name })),
      items: [...items].sort(byCodeOf).map((i) => ({ id: i.id, code: i.code, name: i.name })),
      categories: categories.map((c) => ({ code: c.code, name: c.name })),
      categoryTree: tree(null, 1),
      // `id` là mã kho vì chứng từ lưu thẳng mã.
      warehouses: warehousesDb.all().map((w) => ({ id: w.code, code: w.code, name: w.name })).sort(byCodeOf),
      employees: employees.map((e) => ({ id: e.id, name: e.name })),
      vouchers: salesStore.vouchers
        .map((v) => ({
          id: v.id,
          postingDate: v.postingDate,
          voucherDate: v.voucherDate,
          voucherNo: salesNumberOf(v),
          invoiceNo: v.invoiceNo,
          customerCode: v.customerCode,
          customerName: v.customerName,
          description: v.description,
          total: computeSalesTotals(v.lines).payableAmount,
          employeeName: employeeName.get(v.salesPersonId ?? customers.get(v.customerId)?.salesPersonId ?? '') ?? '',
          groupName: (customers.get(v.customerId)?.groupCodes ?? []).map((c) => groupName.get(c) ?? c).join('; '),
        }))
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.voucherNo.localeCompare(a.voucherNo)),
      orders: salesOrderStore.orders
        .map((o) => ({ id: o.id, orderDate: o.orderDate, orderNo: o.orderNo, description: o.description, customerName: o.customerName }))
        .sort((a, b) => b.orderDate.localeCompare(a.orderDate) || b.orderNo.localeCompare(a.orderNo)),
    });
  },
};

export type ReportOptions = Awaited<ReturnType<typeof reportOptionsDb.options>>;
