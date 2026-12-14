/**
 * Mô phỏng backend của Công cụ dụng cụ → Báo cáo. Không có bảng riêng: tính từ CCDC đã ghi tăng (hoặc khai đầu kỳ)
 * và các chứng từ phân bổ, ghi giảm, theo ngày hạch toán (ghi giảm theo ngày chứng từ).
 */
import {
  codesInGroup,
  distributionAmounts,
  toolAllocated,
  toolDecreasedQuantity,
  toolQuantityLeft,
  toolRemainingPeriods,
  toolUnabsorbedDecrease,
  TOOL_DECREASE_REASON_LABEL,
  type ISODate,
  type PaperSheet,
  type ReportColumn,
  type ReportGroup,
  type ReportParams,
  type ReportResult,
  type ReportRow,
  type Tool,
  type ToolReportId,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, ISO_DATE } from '@/shared/lib/format';
import { delay } from './delay';
import { departmentsDb } from './departmentsDb';
import { col, date, groupBy, money, qty, sum } from './reportColumns';
import { toolStore } from './toolStore';

const OTHER = '<<Khác>>';
const NO_DEPARTMENT = '<<Chưa khai báo đơn vị>>';

const dayBefore = (value: ISODate) => dayjs(value).subtract(1, 'day').format(ISO_DATE);
const vouchersUntil = (value: ISODate) => toolStore.costVouchers.filter((v) => v.postingDate <= value);
const decreasesUntil = (value: ISODate) => toolStore.decreases.filter((v) => v.voucherDate <= value);
/**
 * Giá trị đã phân bổ tại hết ngày `value`, gồm cả phần ghi giảm chưa đưa vào chứng từ phân bổ: phần đó đã hết giá trị
 * (sẽ vào chi phí ở chứng từ phân bổ kế tiếp) nên không còn trong "giá trị còn lại".
 */
const allocatedAt = (tool: Tool, value: ISODate) => toolAllocated(tool, vouchersUntil(value)) + toolUnabsorbedDecrease(tool.id, vouchersUntil(value), decreasesUntil(value));
const quantityAt = (tool: Tool, value: ISODate) => toolQuantityLeft(tool, decreasesUntil(value));
const periodsLeftAt = (tool: Tool, value: ISODate) => toolRemainingPeriods(tool, vouchersUntil(value));

/** Tình trạng của một CCDC tại hết ngày `value`. */
function stateAt(tool: Tool, value: ISODate) {
  const allocated = allocatedAt(tool, value);
  return { tool, allocated, remaining: tool.amount - allocated };
}

/** CCDC đã ghi tăng đến hết ngày `value`, đúng loại đang chọn (gồm cả loại con). */
function toolsUntil(params: ReportParams, value: ISODate): Tool[] {
  const types = new Set(params.toolTypeId ? [params.toolTypeId] : []);
  for (const id of types) toolStore.types.filter((t) => t.parentId === id).forEach((t) => types.add(t.id));
  return toolStore.tools
    .filter((t) => t.recordDate <= value && (!types.size || (t.typeId !== null && types.has(t.typeId))))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * Tháng trong kỳ còn CCDC phải phân bổ mà chưa lập chứng từ (MISA cảnh báo "Trong kỳ có tháng chưa phân bổ").
 * Không có cảnh báo thì số "đã phân bổ" mới đầy đủ.
 */
function missingMonths(from: ISODate, to: ISODate): string | undefined {
  const missing: string[] = [];
  for (let month = dayjs(from).startOf('month'); !month.isAfter(to); month = month.add(1, 'month')) {
    const end = month.endOf('month').format(ISO_DATE);
    const done = toolStore.costVouchers.some((v) => v.year === month.year() && v.month === month.month() + 1);
    const due = toolStore.tools.some((t) => !t.stopAllocation && t.recordDate <= end && stateAt(t, end).remaining > 0);
    if (!done && due) missing.push(month.format('MM/YYYY'));
  }
  return missing.length ? `Trong kỳ có tháng chưa phân bổ: ${missing.join(', ')}. Lập ở Công cụ dụng cụ → Phân bổ chi phí.` : undefined;
}

/* ---------- Bảng tính phân bổ (mẫu in) ---------- */

const cell = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, ...extra });
const num = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, width, type: 'number', parens: true, ...extra });

/** Số tiền phân bổ trong kỳ của một CCDC, gộp theo đối tượng và TK chi phí. */
function spreadInPeriod(toolId: string, from: ISODate, to: ISODate) {
  const rows = new Map<string, { object: string; account: string; value: number }>();
  for (const voucher of toolStore.costVouchers.filter((v) => v.postingDate >= from && v.postingDate <= to)) {
    const amounts = distributionAmounts(voucher);
    for (const d of voucher.distributions.filter((x) => x.toolId === toolId)) {
      const value = amounts.get(d.id) ?? 0;
      if (!value) continue;
      const key = `${d.objectCode}|${d.expenseAccount}`;
      const row = rows.get(key);
      if (row) row.value += value;
      else rows.set(key, { object: d.objectName || d.objectCode, account: d.expenseAccount, value });
    }
  }
  return [...rows.values()];
}

function allocation(params: ReportParams): ReportResult {
  const { from, to } = params;
  const tools = toolsUntil(params, to).filter((t) => !params.skipUsedUp || stateAt(t, dayBefore(from)).remaining > 0);
  if (!tools.length) return { kind: 'paper', sheets: [] };
  const columns: ReportColumn[] = [
    cell('code', 'Mã CCDC', 82),
    cell('name', 'Tên CCDC', 140),
    cell('unit', 'ĐVT', 40),
    num('quantity', 'Số lượng còn lại', 52, { type: 'quantity' }),
    num('periods', 'Số kỳ phân bổ', 48, { type: 'quantity' }),
    num('periodsLeft', 'Số kỳ phân bổ còn lại', 52, { type: 'quantity' }),
    num('amount', 'Giá trị CCDC', 84),
    cell('object', 'Đối tượng phân bổ', 90, { group: 'Phân bổ trong kỳ' }),
    cell('account', 'TK chi phí', 44, { group: 'Phân bổ trong kỳ' }),
    num('value', 'Số tiền', 74, { group: 'Phân bổ trong kỳ' }),
    num('allocated', 'Lũy kế đã PB', 84),
    num('remaining', 'Giá trị còn lại', 84),
    cell('pending', 'TK chờ phân bổ', 44),
  ];
  const states = tools.map((t) => stateAt(t, to));
  let spreadTotal = 0;
  const rows = states.flatMap(({ tool, allocated, remaining }): ReportRow[] => {
    const spread = spreadInPeriod(tool.id, from, to);
    spreadTotal += sum(spread, (s) => s.value);
    const first = spread[0];
    return [
      {
        id: tool.id,
        cells: {
          code: tool.code,
          name: tool.name,
          unit: tool.unit,
          quantity: quantityAt(tool, to),
          periods: tool.periods,
          periodsLeft: periodsLeftAt(tool, to),
          amount: tool.amount,
          object: first?.object ?? '',
          account: first?.account ?? '',
          value: first?.value ?? null,
          allocated,
          remaining,
          pending: tool.pendingAccount,
        },
      },
      // CCDC chia cho nhiều đối tượng: các dòng sau chỉ ghi phần phân bổ.
      ...spread.slice(1).map((s, i): ReportRow => ({ id: `${tool.id}-${i}`, cells: { object: s.object, account: s.account, value: s.value } })),
    ];
  });
  rows.push({
    id: 'total',
    strong: true,
    label: 'Tổng cộng',
    labelSpan: 3,
    cells: {
      quantity: sum(tools, (t) => quantityAt(t, to)),
      amount: sum(tools, (t) => t.amount),
      value: spreadTotal,
      allocated: sum(states, (s) => s.allocated),
      remaining: sum(states, (s) => s.remaining),
    },
  });
  const sheet: PaperSheet = {
    id: 'allocation',
    title: 'Bảng tính phân bổ công cụ dụng cụ',
    subtitle: `Từ ngày ${fmtDate(from)} đến ngày ${fmtDate(to)}`,
    tables: [{ columns, rows }],
    signs: ['Người lập', 'Kế toán trưởng', 'Giám đốc'],
  };
  return { kind: 'paper', sheets: [sheet], warning: missingMonths(from, to) };
}

/* ---------- Bảng ---------- */

type TableExtra = Partial<Omit<Extract<ReportResult, { kind: 'table' }>, 'kind' | 'columns' | 'groups'>>;
const table = (columns: ReportColumn[], groups: ReportGroup[], extra: TableExtra = {}): ReportResult => ({ kind: 'table', columns, groups, ...extra });

function allocationYear(params: ReportParams): ReportResult {
  const year = Number(params.to.slice(0, 4));
  const before = `${year - 1}-12-31`;
  const end = `${year}-12-31`;
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const rows = toolsUntil(params, end)
    .filter((t) => !params.skipUsedUp || stateAt(t, before).remaining > 0)
    .map((tool): ReportRow => {
      const earlier = allocatedAt(tool, before);
      const earlierPeriods = tool.periods - periodsLeftAt(tool, before);
      const inYear = vouchersUntil(end).filter((v) => v.postingDate > before);
      const byMonth = months.map((month) => {
        const own = inYear.filter((v) => Number(v.postingDate.slice(5, 7)) === month);
        return toolAllocated({ id: tool.id, isOpening: false, openingAllocated: 0 }, own);
      });
      const yearTotal = sum(byMonth, (v) => v);
      const periodsLeft = periodsLeftAt(tool, end);
      return {
        id: tool.id,
        cells: {
          code: tool.code,
          name: tool.name,
          unit: tool.unit,
          date: tool.recordDate,
          quantity: tool.quantity,
          amount: tool.amount,
          periods: tool.periods,
          periodAmount: tool.periodAmount,
          earlierPeriods,
          earlier,
          ...Object.fromEntries(months.map((m, i) => [`m${m}`, byMonth[i]!])),
          yearTotal,
          totalPeriods: tool.periods - periodsLeft,
          total: earlier + yearTotal,
          periodsLeft,
          remaining: tool.amount - earlier - yearTotal,
        },
      };
    });
  const BY_MONTH = 'Giá trị phân bổ theo tháng';
  return table(
    [
      col('code', 'Mã CCDC', { width: 90 }),
      col('name', 'Tên CCDC', { width: 150 }),
      col('unit', 'ĐVT', { width: 44 }),
      { ...date('date', 'Ngày ghi tăng'), width: 76 },
      qty('quantity', 'Số lượng ghi tăng', { width: 56 }),
      money('amount', 'Giá trị CCDC', { width: 86 }),
      qty('periods', 'Số kỳ phân bổ', { width: 50 }),
      money('periodAmount', 'Giá trị phân bổ tháng', { width: 82 }),
      qty('earlierPeriods', 'Số kỳ đã phân bổ trước đó', { width: 56 }),
      money('earlier', 'Giá trị đã phân bổ trước đó', { width: 90 }),
      ...months.map((m) => money(`m${m}`, `Tháng ${m}`, { group: BY_MONTH, width: 66 })),
      money('yearTotal', 'Tổng cộng', { group: BY_MONTH, width: 86 }),
      qty('totalPeriods', 'Tổng số kỳ đã phân bổ', { width: 56 }),
      money('total', 'Tổng giá trị đã phân bổ', { width: 90 }),
      qty('periodsLeft', 'Số kỳ còn lại', { width: 50 }),
      money('remaining', 'Giá trị còn lại', { width: 90, parens: true }),
    ],
    [{ id: 'all', rows }],
    { warning: missingMonths(`${year}-01-01`, params.to.slice(0, 4) === dayjs().format('YYYY') ? dayjs().format(ISO_DATE) : end) },
  );
}

function ledger(params: ReportParams): ReportResult {
  const { from, to } = params;
  const rows = toolsUntil(params, to).map((t): ReportRow => {
    const { allocated, remaining } = stateAt(t, to);
    return {
      id: t.id,
      doc: { kind: 'tool', id: t.id },
      cells: {
        code: t.code,
        name: t.name,
        reason: t.reason,
        date: t.recordDate,
        voucherNo: t.voucherNo,
        unit: t.unit,
        increased: t.quantity,
        decreased: toolDecreasedQuantity(t.id, toolStore.decreases.filter((v) => v.voucherDate >= from && v.voucherDate <= to)),
        quantity: quantityAt(t, to),
        amount: t.amount,
        allocated,
        remaining,
        pending: t.pendingAccount,
      },
    };
  });
  return table(
    [
      col('code', 'Mã CCDC', { width: 100 }),
      col('name', 'Tên CCDC', { width: 174 }),
      col('reason', 'Lý do ghi tăng', { width: 130 }),
      { ...date('date', 'Ngày ghi tăng'), width: 90 },
      col('voucherNo', 'Số CT ghi tăng', { width: 95, link: true }),
      col('unit', 'ĐVT', { width: 50 }),
      qty('increased', 'SL ghi tăng', { width: 62 }),
      qty('decreased', 'SL giảm trong kỳ', { width: 62 }),
      qty('quantity', 'SL còn lại', { width: 62 }),
      money('amount', 'Giá trị CCDC', { width: 95 }),
      money('allocated', 'Lũy kế đã PB', { width: 95 }),
      money('remaining', 'Giá trị còn lại', { width: 95 }),
      col('pending', 'TK chờ phân bổ', { width: 75 }),
    ],
    [{ id: 'all', rows }],
    { warning: missingMonths(from, to) },
  );
}

function decrease(params: ReportParams): ReportResult {
  const { from, to } = params;
  const rows = toolStore.decreases
    .filter((v) => v.voucherDate >= from && v.voucherDate <= to)
    .flatMap((voucher) =>
      voucher.lines.flatMap((line): ReportRow[] => {
        const tool = toolStore.tools.find((t) => t.id === line.toolId);
        if (!tool || (params.toolTypeId && tool.typeId !== params.toolTypeId)) return [];
        // Giá trị CCDC của phần giảm chia theo số lượng; đã phân bổ = giá trị - còn lại.
        const amount = tool.quantity > 0 ? Math.round((tool.amount * line.quantity) / tool.quantity) : 0;
        return [
          {
            id: `${voucher.id}|${line.id}`,
            cells: {
              code: tool.code,
              name: tool.name,
              type: toolStore.types.find((t) => t.id === tool.typeId)?.name ?? '',
              date: voucher.voucherDate,
              voucherNo: voucher.voucherNo,
              unit: tool.unit,
              quantity: line.quantity,
              amount,
              allocated: amount - line.remainingValue,
              remaining: line.remainingValue,
              reason: TOOL_DECREASE_REASON_LABEL[voucher.reason],
            },
          },
        ];
      }),
    )
    .sort((a, b) => String(a.cells.date).localeCompare(String(b.cells.date)) || String(a.cells.code).localeCompare(String(b.cells.code)));
  return table(
    [
      col('code', 'Mã CCDC', { width: 100 }),
      col('name', 'Tên CCDC', { width: 190 }),
      col('type', 'Loại CCDC', { width: 130 }),
      { ...date('date', 'Ngày chứng từ'), width: 90 },
      col('voucherNo', 'Số chứng từ', { width: 95 }),
      col('unit', 'ĐVT', { width: 50 }),
      qty('quantity', 'Số lượng', { width: 70 }),
      money('amount', 'Giá trị CCDC', { width: 105 }),
      money('allocated', 'Giá trị đã phân bổ', { width: 110 }),
      money('remaining', 'Giá trị còn lại', { width: 105 }),
      col('reason', 'Lý do giảm', { width: 130 }),
    ],
    [{ id: 'all', rows }],
  );
}

/** Phần của một CCDC ở một đơn vị sử dụng; giá trị chia theo số lượng, dòng cuối nhận phần lẻ. */
interface Share {
  tool: Tool;
  departmentCode: string;
  departmentName: string;
  quantity: number;
  /** Số lượng giảm trong kỳ và số lượng còn lại đến hết kỳ. */
  decreased: number;
  left: number;
  amount: number;
  allocated: number;
}

async function shares(params: ReportParams): Promise<Share[]> {
  const departments = await departmentsDb.list();
  const picks = params.departmentCodes;
  const allowed = picks.length ? new Set(picks.flatMap((code) => [...codesInGroup(departments, code)])) : null;
  return toolsUntil(params, params.to)
    .flatMap((tool): Share[] => {
      const allocated = allocatedAt(tool, params.to);
      const usages = tool.usages.length ? tool.usages : [{ id: '', departmentCode: '', departmentName: NO_DEPARTMENT, quantity: tool.quantity }];
      let amountLeft = tool.amount;
      let allocatedLeft = allocated;
      return usages.map((u, i): Share => {
        const last = i === usages.length - 1;
        const amount = last ? amountLeft : Math.round((tool.amount * u.quantity) / tool.quantity);
        const spread = last ? allocatedLeft : Math.round((allocated * u.quantity) / tool.quantity);
        amountLeft -= amount;
        allocatedLeft -= spread;
        const departmentName = departments.find((d) => d.code === u.departmentCode)?.name ?? u.departmentName;
        const own = (list: typeof toolStore.decreases) => toolDecreasedQuantity(tool.id, list, u.departmentCode);
        const decreased = own(toolStore.decreases.filter((v) => v.voucherDate >= params.from && v.voucherDate <= params.to));
        return { tool, departmentCode: u.departmentCode, departmentName, quantity: u.quantity, decreased, left: u.quantity - own(decreasesUntil(params.to)), amount, allocated: spread };
      });
    })
    .filter((s) => !allowed || allowed.has(s.departmentCode));
}

/** Mỗi đơn vị một dòng có số cộng, bên dưới là các dòng của đơn vị. */
function byDepartmentGroups(list: Share[], rowsOf: (own: Share[]) => ReportRow[]): ReportGroup[] {
  return [...groupBy(list, (s) => s.departmentCode)]
    .sort(([, a], [, b]) => a[0]!.departmentName.localeCompare(b[0]!.departmentName, 'vi'))
    .map(([code, own]) => {
      const rows = rowsOf(own);
      const id = code || 'none';
      return { id, rows, parent: { id, title: `Đơn vị sử dụng: ${own[0]!.departmentName} (${rows.length})` } };
    });
}

async function byDepartment(params: ReportParams): Promise<ReportResult> {
  const groups = byDepartmentGroups(await shares(params), (own) =>
    own.map((s) => ({
      id: `${s.departmentCode}|${s.tool.id}`,
      cells: {
        code: s.tool.code,
        name: s.tool.name,
        unit: s.tool.unit,
        increased: s.quantity,
        decreased: s.decreased,
        quantity: s.left,
        amount: s.amount,
        allocated: s.allocated,
        remaining: s.amount - s.allocated,
      },
    })),
  );
  const VALUE = 'Giá trị của CCDC còn lại';
  return table(
    [
      col('code', 'Mã CCDC', { width: 120 }),
      col('name', 'Tên CCDC', { width: 270 }),
      col('unit', 'ĐVT', { width: 60 }),
      qty('increased', 'Số lượng tăng'),
      qty('decreased', 'Số lượng giảm'),
      qty('quantity', 'Số lượng còn lại'),
      money('amount', 'Tổng giá trị', { group: VALUE }),
      money('allocated', 'Số đã phân bổ', { group: VALUE }),
      money('remaining', 'Số còn lại', { group: VALUE }),
    ],
    groups,
    { warning: missingMonths(params.from, params.to) },
  );
}

async function groupByDepartment(params: ReportParams): Promise<ReportResult> {
  const groups = byDepartmentGroups(await shares({ ...params, toolTypeId: '' }), (own) =>
    [...groupBy(own, (s) => s.tool.groupName || OTHER)]
      .sort(([a], [b]) => a.localeCompare(b, 'vi'))
      .map(([name, list]) => ({
        id: `${list[0]!.departmentCode}|${name}`,
        cells: {
          group: name,
          increased: sum(list, (s) => s.quantity),
          decreased: sum(list, (s) => s.decreased),
          quantity: sum(list, (s) => s.left),
          remaining: sum(list, (s) => s.amount - s.allocated),
        },
      })),
  );
  return table(
    [
      col('group', 'Nhóm CCDC', { width: 420 }),
      qty('increased', 'Số lượng tăng', { width: 140 }),
      qty('decreased', 'Số lượng giảm', { width: 140 }),
      qty('quantity', 'Số lượng còn lại', { width: 140 }),
      money('remaining', 'Giá trị còn lại', { width: 220 }),
    ],
    groups,
    { warning: missingMonths(params.from, params.to) },
  );
}

const REPORTS: Record<ToolReportId, (params: ReportParams) => ReportResult | Promise<ReportResult>> = {
  toolAllocation: allocation,
  toolAllocationYear: allocationYear,
  toolLedger: ledger,
  toolDecrease: decrease,
  toolByDepartment: byDepartment,
  toolGroupByDepartment: groupByDepartment,
};

export const toolReportsDb = {
  async run(id: ToolReportId, params: ReportParams): Promise<ReportResult> {
    await delay(100);
    return REPORTS[id](params);
  },
};
