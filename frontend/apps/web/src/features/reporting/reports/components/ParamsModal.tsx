import { useMemo, useState } from 'react';
import type { ColDef, FirstDataRenderedEvent, SelectionChangedEvent } from 'ag-grid-community';
import type { ReportParams } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, PERIOD_OPTIONS, type PeriodKey } from '@/shared/lib/period';
import { Button, Checkbox, DatePicker, Input, InputNumber, Modal, Radio, Select, useAppApi } from '@/shared/ui';
import type { ReportOptions } from '../api/reportsApi';
import { defaultParams, quarterRange, type PickKind, type ReportDef } from '../config/reports';

type Row = { id: string };

const ACCOUNT_LEVELS = [1, 2, 3];
type ListOptions = { value: string; label: string }[];
/** Danh sách của ô "Tài khoản" theo loại báo cáo. */
const ACCOUNT_OPTIONS = (
  select: NonNullable<ReportDef['accountSelect']>,
  lists: { employeeAccounts: ListOptions; debtAccounts: ListOptions; objectAccounts: ListOptions; toolAccounts: ListOptions; taxAccounts: ListOptions },
): ListOptions =>
  select.of === 'employee'
    ? select.all
      ? lists.employeeAccounts
      : lists.employeeAccounts.slice(1)
    : select.of === 'debt'
      ? lists.debtAccounts
      : select.of === 'tool'
        ? lists.toolAccounts
        : select.of === 'tax'
          ? lists.taxAccounts
          : lists.objectAccounts;
const OBJECT_KINDS = [
  { value: '', label: '<<Tất cả>>' },
  { value: 'customer', label: 'Khách hàng' },
  { value: 'vendor', label: 'Nhà cung cấp' },
  { value: 'employee', label: 'Nhân viên' },
];
const CUMULATIVE_FROM = [{ value: '', label: 'Ngày bắt đầu năm tài chính của kỳ báo cáo' }];
const QUARTERS = [1, 2, 3, 4].map((n) => ({ value: n, label: `Quý ${n}` }));
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Tháng ${i + 1}` }));
const EXPENSE_LEVELS = [1, 2, 3].map((n) => ({ value: n, label: String(n) }));
/** "Kỳ báo cáo" của Ngân sách `[GIẢ ĐỊNH]` (ảnh MISA chỉ thấy "Tháng"): m1…m12, q1…q4, y. */
const BUDGET_PERIODS = [
  ...MONTH_OPTIONS.map((m) => ({ value: `m${m.value}`, label: m.label })),
  ...QUARTERS.map((q) => ({ value: `q${q.value}`, label: q.label })),
  { value: 'y', label: 'Năm' },
];
const TIME_STEPS = [
  { value: 'month', label: 'Tháng' },
  { value: 'quarter', label: 'Quý' },
  { value: 'year', label: 'Năm' },
  // Chưa có ảnh hai kiểu này.
  { value: 'sameTerm', label: 'Cùng kỳ giữa các năm', disabled: true },
  { value: 'twoTerms', label: 'Hai kỳ bất kỳ', disabled: true },
];
const validYear = (year: number | null): year is number => !!year && year >= 2000 && year <= 2100;
const isoMonth = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;

const MULTI_SELECT = { mode: 'multiRow', selectAll: 'filtered', enableClickSelection: true, enableSelectionWithoutKeys: true } as const;
const SINGLE_SELECT = { mode: 'singleRow', checkboxes: false, enableClickSelection: true } as const;
const COL_DEF: ColDef = {};
const dateColumn = (field: string, headerName: string): ColDef => ({ field, headerName, width: 130, valueFormatter: (p) => fmtDate(p.value) });
const PRODUCTION_COLUMNS: ColDef[] = [dateColumn('date', 'Ngày'), { field: 'orderNo', headerName: 'Số lệnh sản xuất', flex: 1, minWidth: 220 }];

const INDENT = '\u00a0\u00a0\u00a0\u00a0';
/** Cột mã thụt theo bậc của danh mục dạng cây. */
const treeColumns = (code: string, name: string): ColDef[] => [
  { field: 'code', headerName: code, width: 220, valueFormatter: (p) => `${INDENT.repeat((p.data?.level ?? 1) - 1)}${p.value}` },
  { field: 'name', headerName: name, flex: 1, minWidth: 260 },
  { field: 'level', headerName: 'Bậc', width: 90, type: 'rightAligned' },
];
const codeColumns = (code: string, name: string): ColDef[] => [
  { field: 'code', headerName: code, width: 220 },
  { field: 'name', headerName: name, flex: 1, minWidth: 260 },
];

const PICKS: Record<PickKind, { title: string; field: 'itemIds' | 'partnerIds' | 'docIds' | 'warehouseCodes' | 'categoryPicks' | 'departmentCodes' | 'accountCodes' | 'statCodes' | 'docTypes' | 'expenseItemCodes' | 'workCodes'; columns: ColDef[]; /** Chỉ chọn một dòng; câu nhắc khi chưa chọn. */ single?: string }> = {
  employee: {
    title: 'nhân viên',
    field: 'partnerIds',
    columns: [
      { field: 'code', headerName: 'Mã nhân viên', width: 170 },
      { field: 'name', headerName: 'Tên nhân viên', flex: 1, minWidth: 220 },
      { field: 'unit', headerName: 'Đơn vị', flex: 1, minWidth: 220 },
    ],
  },
  debtObject: {
    title: 'đối tượng',
    field: 'partnerIds',
    columns: [
      { field: 'code', headerName: 'Mã đối tượng', width: 150 },
      { field: 'name', headerName: 'Tên đối tượng', flex: 1, minWidth: 220 },
      { field: 'address', headerName: 'Địa chỉ', flex: 1, minWidth: 200 },
      { field: 'taxCode', headerName: 'Mã số thuế', width: 130 },
    ],
  },
  debtAccount: { title: 'tài khoản', field: 'accountCodes', columns: treeColumns('Số tài khoản', 'Tên tài khoản') },
  assetAccount: { title: 'tài khoản', field: 'accountCodes', columns: treeColumns('Số tài khoản', 'Tên tài khoản') },
  inventoryAccount: { title: 'tài khoản', field: 'accountCodes', columns: treeColumns('Số tài khoản', 'Tên tài khoản') },
  costPeriod: {
    title: 'kỳ tính giá thành',
    field: 'workCodes',
    columns: [dateColumn('fromDate', 'Từ ngày'), dateColumn('toDate', 'Đến ngày'), { field: 'name', headerName: 'Tên', flex: 1, minWidth: 260 }],
  },
  workProject: { title: 'công trình', field: 'workCodes', columns: treeColumns('Mã công trình', 'Tên công trình') },
  workContract: {
    title: 'hợp đồng',
    field: 'workCodes',
    // Ngày ký, loại hợp đồng: hợp đồng gõ tay trên chứng từ nên chưa có, giữ cột để trống.
    columns: [
      { field: 'code', headerName: 'Mã hợp đồng', width: 200 },
      dateColumn('signDate', 'Ngày ký'),
      { field: 'name', headerName: 'Trích yếu', flex: 1, minWidth: 220 },
      { field: 'contractType', headerName: 'Loại hợp đồng', width: 150 },
    ],
  },
  expenseAccount: { title: 'tài khoản', field: 'accountCodes', columns: treeColumns('Số tài khoản', 'Tên tài khoản') },
  expenseItem: { title: 'khoản mục chi phí', field: 'expenseItemCodes', columns: treeColumns('Mã khoản mục chi phí', 'Tên khoản mục chi phí') },
  project: { title: 'công trình', field: 'workCodes', columns: codeColumns('Mã công trình', 'Tên công trình') },
  contract: { title: 'hợp đồng', field: 'workCodes', columns: codeColumns('Mã hợp đồng/mã dự án', 'Trích yếu') },
  costObject: { title: 'đối tượng THCP', field: 'workCodes', columns: codeColumns('Mã đối tượng THCP', 'Tên đối tượng THCP') },
  workOrder: {
    title: 'đơn hàng',
    field: 'workCodes',
    columns: [{ field: 'orderNo', headerName: 'Số đơn hàng', width: 160 }, dateColumn('orderDate', 'Ngày đơn hàng'), { field: 'customerName', headerName: 'Tên khách hàng', flex: 1, minWidth: 260 }],
  },
  ledgerAccount: {
    title: 'tài khoản',
    field: 'accountCodes',
    columns: [
      { field: 'code', headerName: 'Số tài khoản', width: 180, valueFormatter: (p) => `${'\u00a0\u00a0\u00a0\u00a0'.repeat((p.data?.level ?? 1) - 1)}${p.value}` },
      { field: 'name', headerName: 'Tên tài khoản', flex: 1, minWidth: 260 },
      { field: 'level', headerName: 'Bậc', width: 90, type: 'rightAligned' },
    ],
  },
  statCode: {
    title: 'mã thống kê',
    field: 'statCodes',
    columns: [
      { field: 'code', headerName: 'Mã thống kê', width: 220 },
      { field: 'name', headerName: 'Tên thống kê', flex: 1, minWidth: 260 },
    ],
  },
  journalType: {
    title: 'loại chứng từ',
    field: 'docTypes',
    columns: [
      { field: 'code', headerName: 'Mã loại chứng từ', width: 170 },
      { field: 'name', headerName: 'Tên loại chứng từ', flex: 1, minWidth: 260 },
      { field: 'debit', headerName: 'TK Nợ', width: 100 },
      { field: 'credit', headerName: 'TK Có', width: 100 },
    ],
  },
  sourceType: {
    title: 'loại chứng từ',
    field: 'docTypes',
    single: 'Chưa chọn thì lấy "Bán hàng chưa thu tiền".',
    columns: [
      { field: 'code', headerName: 'Mã loại chứng từ', width: 170 },
      { field: 'name', headerName: 'Tên loại chứng từ', flex: 1, minWidth: 260 },
      { field: 'debit', headerName: 'TK Nợ', width: 100 },
      { field: 'credit', headerName: 'TK Có', width: 100 },
    ],
  },
  warehouse: {
    title: 'kho',
    field: 'warehouseCodes',
    columns: [
      { field: 'code', headerName: 'Mã kho', width: 180 },
      { field: 'name', headerName: 'Tên kho', flex: 1, minWidth: 260 },
    ],
  },
  category: {
    title: 'nhóm',
    field: 'categoryPicks',
    columns: [
      { field: 'code', headerName: 'Mã nhóm', width: 220, valueFormatter: (p) => `${'\u00a0\u00a0\u00a0\u00a0'.repeat((p.data?.level ?? 1) - 1)}${p.value}` },
      { field: 'name', headerName: 'Tên nhóm', flex: 1, minWidth: 260 },
      { field: 'level', headerName: 'Bậc', width: 90, type: 'rightAligned' },
    ],
  },
  department: {
    title: 'đơn vị',
    field: 'departmentCodes',
    columns: [
      { field: 'code', headerName: 'Mã đơn vị', width: 220, valueFormatter: (p) => `${'\u00a0\u00a0\u00a0\u00a0'.repeat((p.data?.level ?? 1) - 1)}${p.value}` },
      { field: 'name', headerName: 'Tên đơn vị', flex: 1, minWidth: 260 },
      { field: 'level', headerName: 'Bậc', width: 90, type: 'rightAligned' },
    ],
  },
  // Danh sách CCDC dùng chung ô lọc `itemIds` với mặt hàng.
  tool: {
    title: 'CCDC',
    field: 'itemIds',
    columns: [
      { field: 'code', headerName: 'Mã CCDC', width: 180 },
      { field: 'name', headerName: 'Tên CCDC', flex: 1, minWidth: 260 },
    ],
  },
  account: {
    title: 'tài khoản',
    field: 'accountCodes',
    columns: [
      { field: 'code', headerName: 'Số tài khoản', width: 180 },
      { field: 'name', headerName: 'Tên tài khoản', flex: 1, minWidth: 260 },
      { field: 'level', headerName: 'Bậc', width: 90, type: 'rightAligned' },
    ],
  },
  productionOrder: { title: 'lệnh sản xuất', field: 'docIds', columns: PRODUCTION_COLUMNS },
  productionIssue: { title: 'lệnh sản xuất', field: 'docIds', columns: [...PRODUCTION_COLUMNS, { field: 'status', headerName: 'Tình trạng', width: 180 }] },
  item: {
    title: 'mặt hàng',
    field: 'itemIds',
    columns: [
      { field: 'code', headerName: 'Mã hàng', width: 180 },
      { field: 'name', headerName: 'Tên hàng', flex: 1, minWidth: 260 },
    ],
  },
  customer: {
    title: 'khách hàng',
    field: 'partnerIds',
    columns: [
      { field: 'code', headerName: 'Mã khách hàng', width: 150 },
      { field: 'name', headerName: 'Tên khách hàng', flex: 1, minWidth: 220 },
      { field: 'address', headerName: 'Địa chỉ', flex: 1, minWidth: 200 },
    ],
  },
  supplier: {
    title: 'nhà cung cấp',
    field: 'partnerIds',
    columns: [
      { field: 'code', headerName: 'Mã nhà cung cấp', width: 160 },
      { field: 'name', headerName: 'Tên nhà cung cấp', flex: 1, minWidth: 220 },
      { field: 'address', headerName: 'Địa chỉ', flex: 1, minWidth: 200 },
    ],
  },
  voucher: {
    title: 'chứng từ',
    field: 'docIds',
    columns: [
      dateColumn('postingDate', 'Ngày hạch toán'),
      dateColumn('voucherDate', 'Ngày chứng từ'),
      { field: 'voucherNo', headerName: 'Số chứng từ', width: 130 },
      { field: 'invoiceNo', headerName: 'Số hóa đơn', width: 120 },
      { field: 'customerCode', headerName: 'Mã đối tượng', width: 130 },
      { field: 'customerName', headerName: 'Tên đối tượng', width: 220 },
      { field: 'description', headerName: 'Diễn giải', width: 200 },
      { field: 'total', headerName: 'Tổng tiền', width: 120, type: 'rightAligned', valueFormatter: (p) => fmtNumber(p.value) },
      { field: 'employeeName', headerName: 'Nhân viên bán hàng', width: 170 },
      { field: 'groupName', headerName: 'Nhóm KH', width: 180 },
    ],
  },
  order: {
    title: 'đơn hàng',
    field: 'docIds',
    columns: [
      dateColumn('orderDate', 'Ngày đơn hàng'),
      { field: 'orderNo', headerName: 'Số đơn hàng', width: 130 },
      { field: 'description', headerName: 'Diễn giải', flex: 1, minWidth: 180 },
      { field: 'customerName', headerName: 'Khách hàng', flex: 1, minWidth: 240 },
    ],
  },
};

/** Lưới tích chọn; không tích dòng nào là lấy tất cả, trừ lưới bắt buộc chọn. */
function PickGrid({ kind, rows, selected, height, required, onChange }: { kind: PickKind; required: boolean; rows: Row[] | undefined; selected: string[]; height: number; onChange: (ids: string[]) => void }) {
  const { title, columns, single } = PICKS[kind];
  return (
    <>
      <div style={{ height }}>
        <DataGrid<Row>
          rowData={rows}
          columnDefs={columns as ColDef<Row>[]}
          defaultColDef={COL_DEF as ColDef<Row>}
          rowSelection={single ? SINGLE_SELECT : MULTI_SELECT}
          getRowId={(p) => p.data.id}
          onFirstDataRendered={(e: FirstDataRenderedEvent<Row>) => {
            const picked = new Set(selected);
            if (picked.size) e.api.forEachNode((node) => node.setSelected(picked.has(node.data!.id)));
          }}
          onSelectionChanged={(e: SelectionChangedEvent<Row>) => onChange(e.api.getSelectedRows().map((r) => r.id))}
        />
      </div>
      <p className="report-params-hint">{single ? (selected.length ? '' : single) : selected.length ? `Đã chọn ${selected.length} ${title}.` : required ? `Chọn ít nhất một ${title}.` : `Không chọn ${title} nào thì lấy tất cả.`}</p>
    </>
  );
}

/** "30, 60, 90" → [30, 60, 90]; null khi không phải dãy số dương tăng dần. */
function parseRanges(text: string): number[] | null {
  const values = text.split(/[,;\s]+/).filter(Boolean).map(Number);
  const valid = values.length > 0 && values.length <= 6 && values.every((v, i) => Number.isInteger(v) && v > (values[i - 1] ?? 0));
  return valid ? values : null;
}

interface ParamsModalProps {
  def: ReportDef;
  initial: ReportParams | null;
  options: ReportOptions | undefined;
  onSubmit: (params: ReportParams) => void;
  onClose: () => void;
}

/** Hộp "Tham số" của một báo cáo, bố cục như MISA: điều kiện ở trên, danh sách để tích chọn ở dưới. */
export function ParamsModal({ def: report, initial, options, onSubmit, onClose }: ParamsModalProps) {
  const { modal } = useAppApi();
  const [params, setParams] = useState<ReportParams>(() => initial ?? defaultParams(report));
  // Có báo cáo đổi danh sách, ô chọn theo "Thống kê theo".
  const def = useMemo(() => ({ ...report, ...report.byStat?.(params.statBy) }), [report, params.statBy]);
  const [period, setPeriod] = useState<PeriodKey>(initial ? 'custom' : (def.defaultPeriod ?? 'monthToDate'));
  const [rangeText, setRangeText] = useState(() => params.ranges.join(', '));
  // Đổi số này để dựng lại các lưới (bỏ tích, bỏ lọc cột).
  const [resetKey, setResetKey] = useState(0);
  // "Hợp đồng" hay "Dự án" của lưới hợp đồng/dự án (mã dự án chính là mã công trình).
  const [workKind, setWorkKind] = useState<'contract' | 'project'>('contract');
  const ranges = parseRanges(rangeText);
  const patch = (next: Partial<ReportParams>) => setParams((p) => ({ ...p, ...next }));
  const lists = useMemo(() => {
    const all = { value: '', label: 'Tất cả' };
    const coded = (rows: { code: string; name: string }[] = []) => [all, ...rows.map((g) => ({ value: g.code, label: g.code === g.name ? g.name : `${g.code} — ${g.name}` }))];
    return {
      groups: coded(options?.groups),
      categories: coded(options?.categories),
      employees: [all, ...(options?.employees ?? []).map((e) => ({ value: e.id, label: e.name }))],
      warehouses: [{ value: '', label: '<<Tất cả>>' }, ...(options?.warehouses ?? []).map((w) => ({ value: w.code, label: `${w.code} — ${w.name}` }))],
      toolTypes: [all, ...(options?.toolTypes ?? []).map((t) => ({ value: t.id, label: `${'\u00a0\u00a0\u00a0\u00a0'.repeat(t.level - 1)}${t.name}` }))],
      currencies: [{ value: '', label: 'Tổng hợp' }, ...(options?.currencies ?? []).map((code) => ({ value: code, label: code }))],
      foreignCurrencies: (options?.currencies ?? []).filter((code) => code !== 'VND').map((code) => ({ value: code, label: code })),
      employeeAccounts: [{ value: '', label: '<<Tất cả>>' }, ...(options?.employeeAccounts ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))],
      debtAccounts: (options?.debtAccounts ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
      toolAccounts: (options?.toolAccounts ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
      taxAccounts: (options?.taxAccounts ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
      objectAccounts: [...(options?.debtAccounts ?? []), ...(options?.employeeAccounts ?? [])].map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
      bankLedgerAccounts: (options?.bankLedgerAccounts ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
      bankAccounts: [all, ...(options?.bankAccounts ?? [])],
      cashJournalAccounts: [...(options?.cashAccounts ?? []), ...(options?.bankLedgerAccounts ?? [])].map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` })),
      sideAccounts: [{ value: '', label: '<<Theo loại chứng từ>>' }, ...(options?.ledgerAccounts ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))],
      expenseAccounts: [{ value: '', label: '<<Tất cả>>' }, ...(options?.expenseAccounts ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))],
      departments: [all, ...(options?.departments ?? []).map((d) => ({ value: d.code, label: `${'\u00a0\u00a0\u00a0\u00a0'.repeat(d.level - 1)}${d.code} — ${d.name}` }))],
    };
  }, [options]);

  // Lưới chứng từ theo kỳ đang chọn; lưới đơn hàng theo kỳ nếu báo cáo lấy theo ngày đơn.
  const rows = useMemo(() => {
    const inPeriod = (date: string) => date >= params.from && date <= params.to;
    return def.grids.map((kind): Row[] | undefined => {
      if (!options) return undefined;
      if (kind === 'item') return options.items;
      if (kind === 'customer') return options.customers;
      if (kind === 'supplier') return options.suppliers;
      if (kind === 'warehouse') return options.warehouses;
      if (kind === 'category') return options.categoryTree;
      if (kind === 'department') return options.departments;
      if (kind === 'tool') return options.tools;
      if (kind === 'account') return options.cashAccounts;
      if (kind === 'expenseAccount') return options.expenseAccounts;
      if (kind === 'expenseItem') return options.expenseItems;
      if (kind === 'project') return options.projects;
      if (kind === 'contract') return options.contracts;
      if (kind === 'employee') return options.employeePicks;
      if (kind === 'debtAccount') return def.accountKinds ? options.debtAccounts.filter((a) => def.accountKinds!.includes(a.kind as 'customer' | 'vendor' | 'employee')) : options.debtAccounts;
      if (kind === 'assetAccount') return options.assetAccounts;
      if (kind === 'inventoryAccount') return options.inventoryAccounts;
      if (kind === 'costPeriod') return options.costPeriods;
      if (kind === 'workProject') return options.projects;
      if (kind === 'workContract') return workKind === 'contract' ? options.contracts : options.projects;
      if (kind === 'debtObject') {
        const kinds = def.objectKindSelect ? (params.statBy ? [params.statBy] : null) : (def.objectKinds ?? null);
        return kinds ? options.debtObjects.filter((o) => o.kinds.some((k) => kinds.includes(k))) : options.debtObjects;
      }
      if (kind === 'costObject') return options.costObjects;
      if (kind === 'workOrder') return options.workOrders;
      if (kind === 'ledgerAccount') return options.ledgerAccounts;
      if (kind === 'statCode') return options.statCodes;
      if (kind === 'journalType' || kind === 'sourceType') return options.journalTypes;
      // Chưa có lệnh sản xuất.
      if (kind === 'productionOrder' || kind === 'productionIssue') return [];
      if (kind === 'voucher') return options.vouchers.filter((v) => inPeriod(v.postingDate));
      return def.ordersInPeriod ? options.orders.filter((o) => inPeriod(o.orderDate)) : options.orders;
    });
  }, [def, options, params.from, params.to, params.statBy, workKind]);
  const submit = () => {
    const missing = def.grids.find((kind) => def.required?.[kind] && !params[PICKS[kind].field].length);
    if (missing) {
      modal.warning({ title: `Bạn chưa chọn <${def.required![missing]}>. Xin vui lòng chọn lại.` });
      return;
    }
    // Chứng từ đã tích nhưng nằm ngoài kỳ mới chọn thì bỏ.
    const docs = def.grids.findIndex((kind) => PICKS[kind].field === 'docIds');
    const shown = docs < 0 ? null : new Set(rows[docs]?.map((r) => r.id));
    onSubmit({
      ...params,
      ranges: ranges ?? params.ranges,
      docIds: shown ? params.docIds.filter((id) => shown.has(id)) : [],
      departmentCodes: def.unitSelect && unitCode ? [unitCode] : params.departmentCodes,
    });
  };
  const changePeriod = (key: PeriodKey) => {
    setPeriod(key);
    if (key === 'custom') return;
    const [from, to] = getPeriodRange(key);
    patch({ from: from.format(ISO_DATE), to: to.format(ISO_DATE) });
  };
  const dateInput = (value: string, onChange: (v: string) => void) => (
    <DatePicker size="small" allowClear={false} format="DD/MM/YYYY" value={dayjs(value)} onChange={(d) => d && onChange(d.format(ISO_DATE))} />
  );
  const invalidDates = (def.period === 'range' || def.period === 'steps') && params.from > params.to;
  const year = Number(params.to.slice(0, 4));
  const quarter = Math.floor((Number(params.to.slice(5, 7)) - 1) / 3) + 1;
  /** Chọn kiểu kỳ mới thì nới "Từ", "Đến" cho tròn tháng, quý, năm. */
  const changeStep = (timeStep: ReportParams['timeStep']) => {
    const from = dayjs(params.from);
    const to = dayjs(params.to);
    if (timeStep === 'month') patch({ timeStep, from: from.startOf('month').format(ISO_DATE), to: to.endOf('month').format(ISO_DATE) });
    else if (timeStep === 'year') patch({ timeStep, from: from.startOf('year').format(ISO_DATE), to: to.endOf('year').format(ISO_DATE) });
    else patch({ timeStep, from: quarterRange(from.year(), Math.floor(from.month() / 3) + 1).from, to: quarterRange(to.year(), Math.floor(to.month() / 3) + 1).to });
  };
  /** Một đầu của khoảng "Từ tháng/quý … năm …". */
  const stepEnd = (end: 'from' | 'to', label: string) => {
    const date = dayjs(params[end]);
    const year = date.year();
    const quarter = Math.floor(date.month() / 3) + 1;
    const set = (y: number, part: number) => {
      if (params.timeStep === 'quarter') patch({ [end]: quarterRange(y, part)[end] });
      else {
        const month = dayjs(isoMonth(y, params.timeStep === 'year' ? (end === 'from' ? 1 : 12) : part));
        patch({ [end]: (end === 'from' ? month : month.endOf('month')).format(ISO_DATE) });
      }
    };
    const part = params.timeStep === 'quarter' ? quarter : date.month() + 1;
    return (
      <div className="report-params-step">
        <span>{label}</span>
        {params.timeStep !== 'year' && (
          <Select size="small" aria-label={`${label}: kỳ`} value={part} options={params.timeStep === 'quarter' ? QUARTERS : MONTH_OPTIONS} onChange={(value) => set(year, value)} />
        )}
        <InputNumber size="small" aria-label={`${label}: năm`} min={2000} max={2100} precision={0} value={year} onChange={(y) => validYear(y) && set(y, part)} />
      </div>
    );
  };
  /** Chưa chọn đơn vị thì lấy đơn vị cấp công ty. */
  const unitCode = params.departmentCodes[0] ?? options?.departments.find((d) => d.level === 1)?.code;
  const budgetPeriod = params.from.slice(5, 7) === params.to.slice(5, 7) ? `m${Number(params.to.slice(5, 7))}` : params.from.slice(5, 7) === '01' && params.to.slice(5, 7) === '12' ? 'y' : `q${quarter}`;
  const setBudgetPeriod = (key: string, y: number) => {
    if (key === 'y') patch({ from: `${y}-01-01`, to: `${y}-12-31` });
    else if (key.startsWith('q')) patch(quarterRange(y, Number(key.slice(1))));
    else {
      const month = dayjs(isoMonth(y, Number(key.slice(1))));
      patch({ from: month.format(ISO_DATE), to: month.endOf('month').format(ISO_DATE) });
    }
  };
  const toolTypeField = def.toolType ? (
    <label>
      <span>Loại CCDC</span>
      <Select size="small" showSearch optionFilterProp="label" value={params.toolTypeId} options={lists.toolTypes} onChange={(toolTypeId) => patch({ toolTypeId })} />
    </label>
  ) : null;
  const currencyField = def.currencySelect ? (
    <label>
      <span>Loại tiền</span>
      <Select size="small" value={params.currency} options={lists.currencies} onChange={(currency) => patch({ currency })} />
    </label>
  ) : null;
  /** "Theo tháng" hoặc "Theo quý": `part` là số tháng hoặc số quý. */
  const setMonthQuarter = (step: 'month' | 'quarter', part: number, y: number) => {
    if (step === 'quarter') patch({ timeStep: step, ...quarterRange(y, Math.min(part, 4)) });
    else {
      const month = dayjs(isoMonth(y, part));
      patch({ timeStep: step, from: month.format(ISO_DATE), to: month.endOf('month').format(ISO_DATE) });
    }
  };
  const setYear = (year: number) => patch({ from: `${year}-01-01`, to: `${year}-12-31` });
  const itemGroupField = def.itemGroup ? (
    <label>
      <span>Nhóm VTHH</span>
      <Select size="small" showSearch optionFilterProp="label" value={params.categoryCode} options={lists.categories} onChange={(categoryCode) => patch({ categoryCode })} />
    </label>
  ) : null;

  return (
    <Modal
      open
      width={860}
      title={def.title}
      onCancel={onClose}
      footer={
        <div className="report-params-footer">
          <Button
            onClick={() => {
              setResetKey((k) => k + 1);
              setParams(defaultParams(def));
              setPeriod(def.defaultPeriod ?? 'monthToDate');
              setRangeText(defaultParams().ranges.join(', '));
            }}
          >
            Xóa điều kiện
          </Button>
          <span className="toolbar-spacer" />
          <Button type="primary" disabled={invalidDates || (def.ranges && !ranges)} onClick={submit}>
            Đồng ý
          </Button>
          <Button onClick={onClose}>Hủy bỏ</Button>
        </div>
      }
    >
      <div className="report-params">
        {def.statBy && (
          <label className="wide">
            <span>{def.statByLabel ?? 'Thống kê theo'}</span>
            <Select size="small" value={params.statBy} options={def.statBy} onChange={(statBy) => patch({ statBy, ...(def.byStat ? { workCodes: [] } : {}) })} />
          </label>
        )}
        {def.period === 'steps' && (
          <>
            <div className="report-params-radio">
              <span>Xem theo kỳ</span>
              <Radio.Group value={params.timeStep} options={TIME_STEPS} onChange={(e) => changeStep(e.target.value as ReportParams['timeStep'])} />
            </div>
            {stepEnd('from', 'Từ')}
            {stepEnd('to', 'Đến')}
          </>
        )}
        {def.period === 'monthQuarter' && (
          <>
            <div className="report-params-radio wide">
              <span>Kỳ báo cáo</span>
              <Radio.Group
                value={params.timeStep === 'quarter' ? 'quarter' : 'month'}
                options={[
                  { value: 'month', label: 'Theo tháng' },
                  { value: 'quarter', label: 'Theo quý' },
                ]}
                onChange={(e) => setMonthQuarter(e.target.value as 'month' | 'quarter', 1, year)}
              />
            </div>
            <label>
              <span>{params.timeStep === 'quarter' ? 'Quý' : 'Tháng'}</span>
              <Select
                size="small"
                aria-label="Tháng hoặc quý"
                value={params.timeStep === 'quarter' ? quarter : Number(params.from.slice(5, 7))}
                options={params.timeStep === 'quarter' ? QUARTERS : MONTH_OPTIONS}
                onChange={(part) => setMonthQuarter(params.timeStep === 'quarter' ? 'quarter' : 'month', part, year)}
              />
            </label>
            <label>
              <span>Năm</span>
              <InputNumber size="small" min={2000} max={2100} precision={0} value={year} onChange={(y) => validYear(y) && setMonthQuarter(params.timeStep === 'quarter' ? 'quarter' : 'month', params.timeStep === 'quarter' ? quarter : Number(params.from.slice(5, 7)), y)} />
            </label>
          </>
        )}
        {def.period !== 'steps' && def.period !== 'monthQuarter' && <label>
          {def.period === 'year' ? (
            <>
              <span>Năm</span>
              <InputNumber size="small" min={2000} max={2100} precision={0} value={Number(params.to.slice(0, 4))} onChange={(year) => year && year >= 2000 && year <= 2100 && setYear(year)} />
            </>
          ) : def.period === 'quarter' ? (
            <>
              <span>Kỳ báo cáo</span>
              <Select size="small" value={quarter} options={QUARTERS} onChange={(q) => patch(quarterRange(year, q))} />
            </>
          ) : def.period === 'budget' ? (
            <>
              <span>Kỳ báo cáo</span>
              <Select size="small" value={budgetPeriod} options={BUDGET_PERIODS} onChange={(key) => setBudgetPeriod(key, year)} />
            </>
          ) : def.period === 'range' ? (
            <>
              <span>Kỳ báo cáo</span>
              <Select size="small" value={period} options={PERIOD_OPTIONS} onChange={changePeriod} />
            </>
          ) : (
            <>
              <span>Đến ngày</span>
              {dateInput(params.to, (to) => patch({ to }))}
            </>
          )}
        </label>}
        {/* Ô thứ hai của hàng đầu: nhóm đối tượng, không có thì nhóm VTHH; để trống cũng giữ chỗ cho "Từ | Đến". */}
        {def.period === 'quarter' || def.period === 'budget' ? (
          <label>
            <span>Năm</span>
            <InputNumber
              size="small"
              min={2000}
              max={2100}
              precision={0}
              value={year}
              onChange={(y) => validYear(y) && (def.period === 'budget' ? setBudgetPeriod(budgetPeriod, y) : patch(quarterRange(y, quarter)))}
            />
          </label>
        ) : def.partnerGroup && !def.currencySelect && !def.foreignCurrency ? (
          <label>
            <span>{def.partnerGroupLabel ?? (def.side === 'payable' ? 'Nhóm NCC' : 'Nhóm KH')}</span>
            <Select size="small" showSearch optionFilterProp="label" value={params.groupCode} options={lists.groups} onChange={(groupCode) => patch({ groupCode })} />
          </label>
        ) : def.foreignCurrency ? (
          <label>
            <span>Loại tiền</span>
            <Select size="small" value={params.currency} options={lists.foreignCurrencies} onChange={(currency) => patch({ currency })} />
          </label>
        ) : (
          def.period !== 'asOf' && def.period !== 'steps' && def.period !== 'monthQuarter' && (itemGroupField ?? toolTypeField ?? (def.bankLedgerAccount || def.cashJournal ? null : currencyField) ?? <div />)
        )}
        {def.period === 'range' && (
          <>
            <label>
              <span>Từ</span>
              {dateInput(params.from, (from) => {
                setPeriod('custom');
                patch({ from });
              })}
            </label>
            <label>
              <span>Đến</span>
              {dateInput(params.to, (to) => {
                setPeriod('custom');
                patch({ to });
              })}
            </label>
          </>
        )}
        {(def.period === 'quarter' || def.period === 'budget') && (
          <>
            <label>
              <span>Từ</span>
              <DatePicker size="small" disabled format="DD/MM/YYYY" value={dayjs(params.from)} />
            </label>
            <label>
              <span>Đến</span>
              <DatePicker size="small" disabled format="DD/MM/YYYY" value={dayjs(params.to)} />
            </label>
          </>
        )}
        {def.accountSelect && (
          <label>
            <span>Tài khoản</span>
            <Select
              size="small"
              showSearch
              optionFilterProp="label"
              value={params.accountNo}
              options={ACCOUNT_OPTIONS(def.accountSelect, lists)}
              onChange={(accountNo) => patch({ accountNo })}
            />
          </label>
        )}
        {def.objectKindSelect && (
          <label>
            <span>Loại đối tượng</span>
            <Select
              size="small"
              value={params.statBy}
              options={OBJECT_KINDS}
              onChange={(statBy) => {
                setResetKey((k) => k + 1);
                patch({ statBy, partnerIds: [] });
              }}
            />
          </label>
        )}
        {def.partnerGroup && (def.currencySelect || def.foreignCurrency) && (
          <label>
            <span>{def.partnerGroupLabel ?? 'Nhóm KH'}</span>
            <Select size="small" showSearch optionFilterProp="label" value={params.groupCode} options={lists.groups} onChange={(groupCode) => patch({ groupCode })} />
          </label>
        )}
        {def.accountLevel && (
          <label>
            <span>Bậc tài khoản</span>
            <Select size="small" value={params.accountLevel} options={ACCOUNT_LEVELS.map((n) => ({ value: n, label: String(n) }))} onChange={(accountLevel) => patch({ accountLevel })} />
          </label>
        )}
        {def.cumulativeFrom && (
          <label className="wide">
            <span>Lấy lũy kế PS từ</span>
            <Select size="small" value="" options={CUMULATIVE_FROM} />
          </label>
        )}
        {(def.partnerGroup || def.period === 'asOf' || def.period === 'steps') && itemGroupField}
        {def.compareYears && (
          <label>
            <span>So sánh với</span>
            <div className="report-params-step">
              <InputNumber size="small" aria-label="Số năm so sánh" min={1} max={5} precision={0} value={params.compareYears} onChange={(n) => n && patch({ compareYears: n })} />
              <span>Năm trước</span>
            </div>
          </label>
        )}
        {def.unitSelect && (
          <label className="wide">
            <span>Đơn vị</span>
            <Select
              size="small"
              showSearch
              optionFilterProp="label"
              value={unitCode}
              options={lists.departments.slice(1)}
              onChange={(code) => patch({ departmentCodes: [code] })}
            />
          </label>
        )}
        {def.fixed?.map((field) => (
          <label key={field.label} className={field.value.length > 20 ? 'wide' : undefined}>
            <span>{field.label}</span>
            <Select size="small" value={field.value} options={[{ value: field.value, label: field.value }]} />
          </label>
        ))}
        {def.expenseLevel && (
          <label>
            <span>{def.expenseLevel}</span>
            <Select size="small" value={params.expenseLevel} options={EXPENSE_LEVELS} onChange={(expenseLevel) => patch({ expenseLevel })} />
          </label>
        )}
        {def.warehouseSelect && (
          <label>
            <span>Kho</span>
            <Select
              size="small"
              showSearch
              optionFilterProp="label"
              value={params.warehouseCodes[0] ?? ''}
              options={lists.warehouses}
              onChange={(code) => patch({ warehouseCodes: code ? [code] : [] })}
            />
          </label>
        )}
        {def.bankLedgerAccount && (
          <>
            <label>
              <span>Tài khoản</span>
              <Select size="small" value={params.accountNo} options={lists.bankLedgerAccounts} onChange={(accountNo) => patch({ accountNo })} />
            </label>
            {currencyField}
          </>
        )}
        {def.bankAccountSelect && (
          <label>
            <span>TK Ngân hàng</span>
            <Select size="small" showSearch optionFilterProp="label" value={params.bankAccountId} options={lists.bankAccounts} onChange={(bankAccountId) => patch({ bankAccountId })} />
          </label>
        )}
        {def.cashJournal && (
          <>
            <label>
              <span>Tài khoản</span>
              <Select size="small" showSearch optionFilterProp="label" value={params.accountNo} options={lists.cashJournalAccounts} onChange={(accountNo) => patch({ accountNo, bankAccountId: '' })} />
            </label>
            <label>
              <span>Loại tiền</span>
              <Select size="small" value={params.currency} options={lists.currencies} onChange={(currency) => patch({ currency })} />
            </label>
            <label>
              <span>TK Ngân hàng</span>
              <Select
                size="small"
                showSearch
                optionFilterProp="label"
                disabled={!params.accountNo.startsWith('112')}
                value={params.bankAccountId}
                options={lists.bankAccounts}
                onChange={(bankAccountId) => patch({ bankAccountId })}
              />
            </label>
          </>
        )}
        {def.expenseAccountSelect && (
          <label>
            <span>Tài khoản</span>
            <Select size="small" showSearch optionFilterProp="label" value={params.accountNo} options={lists.expenseAccounts} onChange={(accountNo) => patch({ accountNo })} />
          </label>
        )}
        {def.sideAccount && (
          <label>
            <span>Tài khoản {def.sideAccount}</span>
            <Select size="small" showSearch optionFilterProp="label" value={params.accountNo} options={lists.sideAccounts} onChange={(accountNo) => patch({ accountNo })} />
          </label>
        )}
        {def.departmentSelect && (
          <label>
            <span>{def.departmentLabel ?? 'Đơn vị sử dụng'}</span>
            <Select
              size="small"
              showSearch
              optionFilterProp="label"
              value={params.departmentCodes[0] ?? ''}
              options={lists.departments}
              onChange={(code) => patch({ departmentCodes: code ? [code] : [] })}
            />
          </label>
        )}
        {def.radio && (
          <div className={def.radio.label ? 'wide report-params-radio' : 'wide report-params-radio report-params-radio-stack'}>
            {def.radio.label && <span>{def.radio.label}</span>}
            <Radio.Group value={params.statBy} onChange={(e) => patch({ statBy: e.target.value as string })} options={def.radio.options} />
          </div>
        )}
        {def.employee && (
          <label>
            <span>{def.side === 'payable' ? 'NV mua hàng' : 'Nhân viên'}</span>
            <Select size="small" showSearch optionFilterProp="label" value={params.employeeId} options={lists.employees} onChange={(employeeId) => patch({ employeeId })} />
          </label>
        )}
        {def.noticeDate && (
          <label>
            <span>{def.noticeDate}</span>
            {dateInput(params.noticeDate, (noticeDate) => patch({ noticeDate }))}
          </label>
        )}
        {def.ranges && (
          <label className="wide">
            <span>Khoảng nợ (ngày)</span>
            <Input size="small" status={ranges ? '' : 'error'} value={rangeText} onChange={(e) => setRangeText(e.target.value)} placeholder="30, 60, 90, 120" />
          </label>
        )}
      </div>
      {invalidDates && <p className="report-params-error">"Từ" phải trước "Đến".</p>}
      {def.grids.map((kind, i) => {
        const field = PICKS[kind].field;
        return (
          <div key={`${kind}-${resetKey}-${kind === 'workContract' ? workKind : ''}`}>
            {kind === 'workContract' && (
              <Radio.Group
                className="report-params-work-kind"
                value={workKind}
                options={[
                  { value: 'contract', label: 'Hợp đồng' },
                  { value: 'project', label: 'Dự án' },
                ]}
                onChange={(e) => {
                  setWorkKind(e.target.value as 'contract' | 'project');
                  patch({ workCodes: [] });
                }}
              />
            )}
            <PickGrid
              kind={kind}
              rows={rows[i]}
              selected={params[field]}
              required={!!def.required?.[kind]}
              height={def.grids.length > 2 ? 170 : def.grids.length > 1 ? 200 : 300}
              onChange={(ids) => patch({ [field]: ids })}
            />
          </div>
        );
      })}
      {def.checks?.map((check) => (
        <div key={check.field}>
          <Checkbox disabled={check.when !== undefined && params.statBy !== check.when} checked={params[check.field]} onChange={(e) => patch({ [check.field]: e.target.checked })}>
            {check.label}
          </Checkbox>
        </div>
      ))}
      {def.lockedChecks?.map((check) => (
        <div key={check.label}>
          <Checkbox disabled checked={check.checked}>
            {check.label}
          </Checkbox>
        </div>
      ))}
      {def.statements && (
        <table className="report-params-statements">
          <thead>
            <tr>
              <th />
              <th>Mã báo cáo</th>
              <th>Tên báo cáo</th>
            </tr>
          </thead>
          <tbody>
            {def.statements.map((s) => (
              <tr key={s.id}>
                <td>
                  <Checkbox
                    aria-label={`Lập ${s.code}`}
                    disabled={s.id === def.id}
                    checked={s.id === def.id || params.statements.includes(s.id)}
                    onChange={(e) =>
                      patch({
                        // Giữ đúng thứ tự B01, B02, B03 khi in.
                        statements: def.statements!.map((x) => x.id).filter((id) => (id === s.id ? e.target.checked : params.statements.includes(id))),
                      })
                    }
                  />
                </td>
                <td>{s.code}</td>
                <td>{s.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {def.director && (
        <div className="report-params report-params-sign">
          <label>
            <span>Giám đốc</span>
            <Input size="small" value={params.director} onChange={(e) => patch({ director: e.target.value })} />
          </label>
          <label>
            <span>Ngày lập</span>
            {dateInput(params.noticeDate, (noticeDate) => patch({ noticeDate }))}
          </label>
        </div>
      )}
    </Modal>
  );
}
