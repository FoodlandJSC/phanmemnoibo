/**
 * Mô phỏng backend của Báo cáo → Tổng hợp → Sổ công nợ (ảnh MISA ngày 14/12/2026). Lấy cùng bút toán với sổ cái nên số
 * khớp Báo cáo tài chính và Sổ chi tiết các tài khoản.
 *
 * Đối tượng của bút toán là `partnerId` (khách hàng, nhà cung cấp, nhân viên). Công trình, hợp đồng lấy từ ô tương ứng
 * trên dòng chứng từ. [GIẢ ĐỊNH] Số dư đầu kỳ theo hợp đồng lấy từ tab "Chi tiết theo nhân viên, đơn vị, đơn hàng, hợp đồng"
 * của số dư ban đầu; số dư đầu kỳ chưa có ô công trình nên đầu kỳ theo công trình chỉ có số phát sinh trước kỳ.
 */
import {
  codesInGroup,
  type Account,
  type AccountObject,
  type DebtBookReportId,
  type ID,
  type PaperSheet,
  type ReportColumn,
  type ReportGroup,
  type ReportParams,
  type ReportResult,
  type ReportRow,
} from '@foodland/shared';
import { accountObjectsDb } from './accountObjectsDb';
import { accountsDb } from './accountsDb';
import { delay } from './delay';
import { departmentsDb } from './departmentsDb';
import { FORM_BASIS, rangeText } from './financialReportsDb';
import type { Posting, Side } from './generalLedger';
import { inRange, load, merged, type Data } from './ledgerReportsDb';
import { openingStore } from './openingStore';
import { partnerGroupsDb } from './partnerGroupsDb';
import { col, date, groupBy, money, sum } from './reportColumns';

type Cells = ReportRow['cells'];
const row = (id: string, cells: Cells, extra: Partial<ReportRow> = {}): ReportRow => ({ id, cells, ...extra });
const text = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => col(key, title, { width, ...extra });
const amount = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => money(key, title, { width, parens: true, ...extra });
const day = (key: string, title: string, width: number, group?: string): ReportColumn => ({ ...date(key, title), width, group });
/** Cột số của mẫu in: số 0 để trống. */
const figure = (key: string, title: string, width: number, group?: string) => amount(key, title, width, { group, blankZero: true, sum: false });

const NO_DATA = [] as ReportGroup[];
const table = (title: string, subtitle: string, columns: ReportColumn[], groups: ReportGroup[], totals?: Record<string, number>): ReportResult => ({
  kind: 'table',
  title,
  subtitle,
  columns,
  groups,
  totals,
});

/** Cặp ô Nợ/Có của một số dư (Nợ − Có). */
const sides = (net: number) => ({ debit: Math.max(Math.round(net), 0), credit: Math.max(-Math.round(net), 0) });
const startsWithAny = (account: string, prefixes: string[]) => prefixes.some((p) => account.startsWith(p));

/* ---------- Đối tượng ---------- */

type Kind = 'customer' | 'vendor' | 'employee';
const KIND_LABEL: Record<Kind, string> = { customer: 'Khách hàng', vendor: 'Nhà cung cấp', employee: 'Nhân viên' };
const isKind = (o: AccountObject, kind: string) => !kind || (kind === 'customer' ? o.isCustomer : kind === 'vendor' ? o.isVendor : o.isEmployee);

interface Directory {
  objects: Map<ID, AccountObject>;
  accounts: Account[];
  /** Tên đơn vị của nhân viên. */
  unitOf: (o: AccountObject | undefined) => string;
  /** Đối tượng có nằm trong điều kiện: loại, nhóm, đối tượng được tích. */
  accepts: (partnerId: ID) => boolean;
}

/** `only` ép loại đối tượng (báo cáo công nợ nhân viên); không có thì theo ô "Loại đối tượng" (`statBy`). */
async function directory(params: ReportParams, only?: Kind): Promise<Directory> {
  const [objects, accounts, departments, groups] = await Promise.all([accountObjectsDb.list(), accountsDb.list(), departmentsDb.list(), partnerGroupsDb.list()]);
  const byId = new Map(objects.map((o) => [o.id, o]));
  const unitNames = new Map(departments.map((d) => [d.code, d.name]));
  const picked = new Set(params.partnerIds);
  const groupCodes = params.groupCode ? codesInGroup(groups, params.groupCode) : null;
  const kind = only ?? params.statBy;
  return {
    objects: byId,
    accounts,
    unitOf: (o) => (o ? (unitNames.get(o.departmentCode) ?? '') : ''),
    accepts: (id) => {
      const o = byId.get(id);
      return !!o && isKind(o, kind) && (!picked.size || picked.has(id)) && (!groupCodes || o.groupCodes.some((c) => groupCodes.has(c)));
    },
  };
}

/** Tài khoản theo dõi chi tiết theo đối tượng thuộc các loại này. */
const accountCodesOf = (dir: Directory, kinds: Kind[]) => dir.accounts.filter((a) => a.trackObject && kinds.includes(a.objectKind)).map((a) => a.code).sort();

/* ---------- Bút toán của một đối tượng trên một tài khoản ---------- */

/** Một bút toán nhìn từ tài khoản công nợ. */
interface Line {
  e: Posting;
  account: string;
  counter: string;
  debit: number;
  credit: number;
}
const lineOf = (e: Posting, side: Side): Line => ({
  e,
  account: e[side],
  counter: e[side === 'debit' ? 'credit' : 'debit'],
  debit: side === 'debit' ? e.amount : 0,
  credit: side === 'credit' ? e.amount : 0,
});
const linesOn = (e: Posting, prefixes: string[]) => (['debit', 'credit'] as const).filter((side) => startsWithAny(e[side], prefixes)).map((side) => lineOf(e, side));

/** Bút toán trước kỳ (cho số dư đầu kỳ) và trong kỳ (cộng gộp nếu được chọn). */
function splitEntries(data: Data, params: ReportParams) {
  const inPeriod = data.entries.filter(inRange(params.from, params.to));
  return { before: data.entries.filter((e) => e.date < params.from), period: params.merge ? merged(inPeriod) : inPeriod };
}

/** Số dư đầu kỳ nhập tay chỉ có tiền Việt. */
const hasOpening = (params: ReportParams) => !params.currency || params.currency === 'VND';

interface Pair {
  partnerId: ID;
  account: string;
  /** Nợ − Có đầu kỳ. */
  opening: number;
  lines: Line[];
}

/** Từng cặp (đối tượng, tài khoản) có số dư đầu kỳ hoặc phát sinh; tài khoản khớp theo đầu số. */
function pairsOf(data: Data, params: ReportParams, dir: Directory, prefixes: string[]): Pair[] {
  const pairs = new Map<string, Pair>();
  const get = (partnerId: ID, account: string) => {
    const key = `${partnerId}|${account}`;
    const found = pairs.get(key);
    if (found) return found;
    const created: Pair = { partnerId, account, opening: 0, lines: [] };
    pairs.set(key, created);
    return created;
  };
  if (hasOpening(params)) {
    for (const o of data.book.opening) if (o.partnerId && startsWithAny(o.account, prefixes) && dir.accepts(o.partnerId)) get(o.partnerId, o.account).opening += o.amount;
  }
  const { before, period } = splitEntries(data, params);
  for (const e of before) if (e.partnerId && dir.accepts(e.partnerId)) for (const l of linesOn(e, prefixes)) get(e.partnerId, l.account).opening += l.debit - l.credit;
  for (const e of period) if (e.partnerId && dir.accepts(e.partnerId)) for (const l of linesOn(e, prefixes)) get(e.partnerId, l.account).lines.push(l);
  return [...pairs.values()].filter((p) => Math.round(p.opening) !== 0 || p.lines.length > 0);
}

/** Dòng "Số dư đầu kỳ" rồi các bút toán có số dư lũy tiến. */
function ledgerRows(id: string, pair: Pair, cellsOf: (l: Line) => Cells, openingLabel = 'Số dư đầu kỳ'): ReportRow[] {
  let running = Math.round(pair.opening);
  const open = sides(running);
  return [
    row(`${id}|open`, { description: openingLabel, balanceDebit: open.debit, balanceCredit: open.credit }, { strong: true }),
    ...pair.lines.map((l, i) => {
      running += l.debit - l.credit;
      const after = sides(running);
      return row(`${id}|${i}`, { ...cellsOf(l), debit: l.debit, credit: l.credit, balanceDebit: after.debit, balanceCredit: after.credit }, { doc: l.e.source.doc });
    }),
  ];
}

const byName = (dir: Directory) => (a: Pair, b: Pair) =>
  (dir.objects.get(a.partnerId)?.name ?? '').localeCompare(dir.objects.get(b.partnerId)?.name ?? '', 'vi') || a.account.localeCompare(b.account);

/* ---------- Sổ chi tiết tài khoản theo đối tượng ---------- */

async function objectLedger(data: Data, params: ReportParams): Promise<ReportResult> {
  const dir = await directory(params);
  const account = params.accountNo || '131';
  const pairs = pairsOf(data, params, dir, [account]).sort(byName(dir));
  const columns: ReportColumn[] = [
    day('docDate', 'Ngày chứng từ', 100),
    text('docNo', 'Số chứng từ', 110, { link: true }),
    text('description', 'Diễn giải', 360),
    text('counter', 'TK đối ứng', 90),
    amount('debit', 'Nợ', 130, { group: 'Số phát sinh' }),
    amount('credit', 'Có', 130, { group: 'Số phát sinh' }),
    amount('balanceDebit', 'Nợ', 130, { group: 'Số dư', sum: false }),
    amount('balanceCredit', 'Có', 130, { group: 'Số dư', sum: false }),
  ];
  const perObject = groupBy(pairs, (p) => p.partnerId);
  // [TỪ ẢNH] Hai dòng nhóm: "Tên đối tượng : … (số TK)" rồi "TK công nợ : … (số dòng)", mỗi dòng có tổng phát sinh.
  const groups = pairs.map((pair): ReportGroup => {
    const id = `${pair.partnerId}|${pair.account}`;
    const rows = ledgerRows(id, pair, (l) => ({ docDate: l.e.source.docDate, docNo: l.e.source.docNo, description: l.e.source.description, counter: l.counter }));
    return {
      id,
      rows,
      parent: {
        id,
        title: `TK công nợ : ${pair.account} (${rows.length})`,
        parent: { id: pair.partnerId, title: `Tên đối tượng : ${dir.objects.get(pair.partnerId)?.name ?? ''} (${perObject.get(pair.partnerId)?.length ?? 0})` },
      },
    };
  });
  const kind = params.statBy ? KIND_LABEL[params.statBy as Kind] : '<<Tất cả>>';
  return table('Sổ chi tiết tài khoản theo đối tượng', `Tài khoản: ${account}; Loại đối tượng: ${kind}; ${rangeText(params.from, params.to)}`, columns, groups);
}

/* ---------- S31-DN: Sổ chi tiết thanh toán với người mua (người bán) ---------- */

const BOOK_NOTES = ['- Sổ này có ..... trang, đánh số từ trang số 01 đến trang .....', '- Ngày mở sổ: ..............................'];
/** Dòng chữ của mẫu sổ ("Số dư đầu kỳ"…). */
const caption = (id: string, description: string, cells: Cells = {}) => row(id, { description, ...cells }, { strong: true });

async function partnerPaymentLedger(data: Data, params: ReportParams): Promise<ReportResult> {
  const dir = await directory(params);
  const debtAccounts = accountCodesOf(dir, ['customer', 'vendor']);
  const chosen = params.accountCodes.length ? params.accountCodes : debtAccounts;
  const pairs = pairsOf(data, params, dir, chosen)
    // Chỉ đối tượng khách hàng, nhà cung cấp.
    .filter((p) => dir.objects.get(p.partnerId)?.isCustomer || dir.objects.get(p.partnerId)?.isVendor)
    .sort((a, b) => a.account.localeCompare(b.account) || byName(dir)(a, b));
  const names = new Map(dir.accounts.map((a) => [a.code, a.name]));
  const columns: ReportColumn[] = [
    day('date', 'Ngày tháng ghi sổ', 78),
    text('docNo', 'Số hiệu', 90, { group: 'Chứng từ', link: true }),
    day('docDate', 'Ngày tháng', 78, 'Chứng từ'),
    text('description', 'Diễn giải', 230),
    text('counter', 'TK đối ứng', 62),
    text('term', 'Thời hạn được chiết khấu', 70),
    figure('debit', 'Nợ', 95, 'Số phát sinh'),
    figure('credit', 'Có', 95, 'Số phát sinh'),
    figure('balanceDebit', 'Nợ', 95, 'Số dư'),
    figure('balanceCredit', 'Có', 95, 'Số dư'),
  ];
  const sheets = pairs.map((pair): PaperSheet => {
    const open = sides(pair.opening);
    let running = Math.round(pair.opening);
    const debit = sum(pair.lines, (l) => l.debit);
    const credit = sum(pair.lines, (l) => l.credit);
    const closing = sides(pair.opening + debit - credit);
    const rows = [
      caption('open', 'Số dư đầu kỳ', { balanceDebit: open.debit, balanceCredit: open.credit }),
      caption('moves', 'Số phát sinh trong kỳ'),
      ...pair.lines.map((l, i) => {
        running += l.debit - l.credit;
        const after = sides(running);
        return row(
          `${i}`,
          { date: l.e.date, docNo: l.e.source.docNo, docDate: l.e.source.docDate, description: l.e.source.description, counter: l.counter, debit: l.debit, credit: l.credit, balanceDebit: after.debit, balanceCredit: after.credit },
          { doc: l.e.source.doc },
        );
      }),
      caption('sum', 'Cộng số phát sinh', { debit, credit }),
      caption('close', 'Số dư cuối kỳ', { balanceDebit: closing.debit, balanceCredit: closing.credit }),
    ];
    return {
      id: `${pair.account}|${pair.partnerId}`,
      formCode: { code: 'S31-DN', basis: FORM_BASIS },
      title: 'Sổ chi tiết thanh toán với người mua (người bán)',
      subtitle: `(Dùng cho TK: ${debtAccounts.join(', ')})`,
      heading: rangeText(params.from, params.to),
      tables: [
        {
          lines: [
            { text: `Tài khoản:  ${[pair.account, names.get(pair.account)].filter(Boolean).join(' - ')}`, bold: true },
            { text: `Đối tượng:  ${dir.objects.get(pair.partnerId)?.name ?? ''}`, bold: true },
          ],
          columns,
          letters: ['A', 'B', 'C', 'D', 'E', '1', '2', '3', '4', '5'],
          rows,
        },
      ],
      notes: BOOK_NOTES,
      signDate: true,
      signs: ['Người ghi sổ', 'Kế toán trưởng'],
    };
  });
  return { kind: 'paper', sheets };
}

/* ---------- Sổ theo dõi thanh toán bằng ngoại tệ ---------- */

/**
 * [GIẢ ĐỊNH] Phần mềm mới nhập chứng từ bằng tiền Việt (chỉ phiếu thu, chi có ô loại tiền, tỷ giá) nên sổ này gần như
 * trống. Số bút toán là tiền quy đổi; số tiền nguyên tệ = số quy đổi chia tỷ giá của chứng từ.
 */
async function foreignPaymentLedger(data: Data, params: ReportParams): Promise<ReportResult> {
  const dir = await directory(params);
  const account = params.accountNo || '131';
  const foreign = params.currency && params.currency !== 'VND' ? params.currency : '';
  const pairs = foreign ? pairsOf(data, params, dir, [account]).sort(byName(dir)) : [];
  const original = (l: Line) => Math.round((l.e.amount / (l.e.source.exchangeRate || 1)) * 100) / 100;
  const columns: ReportColumn[] = [
    text('partner', 'Tên đối tượng', 200),
    day('date', 'Ngày hạch toán', 100),
    day('docDate', 'Ngày chứng từ', 100),
    text('docNo', 'Số chứng từ', 100, { link: true }),
    text('description', 'Diễn giải', 240),
    text('account', 'TK công nợ', 90),
    text('counter', 'TK đối ứng', 90),
    amount('rate', 'Tỷ giá hối đoái', 100, { sum: false }),
    amount('debitAmount', 'Số tiền', 110, { group: 'Phát sinh Nợ' }),
    amount('debitConverted', 'Quy đổi', 120, { group: 'Phát sinh Nợ' }),
    amount('creditAmount', 'Số tiền', 110, { group: 'Phát sinh Có' }),
    amount('creditConverted', 'Quy đổi', 120, { group: 'Phát sinh Có' }),
    amount('balanceDebitAmount', 'Số tiền', 110, { group: 'Dư Nợ', sum: false }),
    amount('balanceDebitConverted', 'Quy đổi', 120, { group: 'Dư Nợ', sum: false }),
    amount('balanceCreditAmount', 'Số tiền', 110, { group: 'Dư Có', sum: false }),
    amount('balanceCreditConverted', 'Quy đổi', 120, { group: 'Dư Có', sum: false }),
  ];
  const rows = pairs.flatMap((pair) => {
    const partner = dir.objects.get(pair.partnerId)?.name ?? '';
    let converted = Math.round(pair.opening);
    let original$ = 0;
    return pair.lines.map((l, i) => {
      converted += l.debit - l.credit;
      original$ += (l.debit ? 1 : -1) * original(l);
      const balance = { debit: original$ > 0 ? original$ : 0, credit: original$ < 0 ? -original$ : 0 };
      const inVnd = sides(converted);
      return row(
        `${pair.partnerId}|${pair.account}|${i}`,
        {
          partner,
          date: l.e.date,
          docDate: l.e.source.docDate,
          docNo: l.e.source.docNo,
          description: l.e.source.description,
          account: l.account,
          counter: l.counter,
          rate: l.e.source.exchangeRate,
          debitAmount: l.debit ? original(l) : 0,
          debitConverted: l.debit,
          creditAmount: l.credit ? original(l) : 0,
          creditConverted: l.credit,
          balanceDebitAmount: balance.debit,
          balanceDebitConverted: inVnd.debit,
          balanceCreditAmount: balance.credit,
          balanceCreditConverted: inVnd.credit,
        },
        { doc: l.e.source.doc },
      );
    });
  });
  const kind = params.statBy ? KIND_LABEL[params.statBy as Kind] : '<<Tất cả>>';
  return table(
    'Sổ theo dõi thanh toán bằng ngoại tệ',
    `Tài khoản: ${account}; Loại tiền: ${params.currency || 'VND'}; Loại đối tượng: ${kind}; ${rangeText(params.from, params.to)}`,
    columns,
    rows.length ? [{ id: 'all', rows }] : NO_DATA,
  );
}

/* ---------- Công nợ nhân viên ---------- */

const EMPLOYEE_TITLE = 'công nợ nhân viên';
const workTitle = (mode: 'project' | 'contract') => (mode === 'contract' ? 'hợp đồng' : 'công trình');

/** Công trình, hợp đồng ghi trên dòng chứng từ. [GIẢ ĐỊNH] "Hợp đồng/dự án": dự án cũng là mã công trình. */
const worksOf = (e: Posting, mode: 'project' | 'contract') =>
  [...new Set(mode === 'project' ? [e.work.project] : [...e.work.contracts, e.work.project])].filter(Boolean);

interface WorkPair {
  work: string;
  partnerId: ID;
  account: string;
  opening: number;
  lines: Line[];
}

/** Nợ − Có đầu kỳ và bút toán trong kỳ của từng (công trình hoặc hợp đồng, nhân viên, tài khoản) trong số `wanted`. */
function workPairs(data: Data, params: ReportParams, dir: Directory, prefixes: string[], mode: 'project' | 'contract', wanted: Set<string>): WorkPair[] {
  const pairs = new Map<string, WorkPair>();
  const get = (work: string, partnerId: ID, account: string) => {
    const key = `${work}|${partnerId}|${account}`;
    const found = pairs.get(key);
    if (found) return found;
    const created: WorkPair = { work, partnerId, account, opening: 0, lines: [] };
    pairs.set(key, created);
    return created;
  };
  const { before, period } = splitEntries(data, params);
  const each = (entries: Posting[], add: (pair: WorkPair, line: Line) => void) => {
    for (const e of entries) {
      if (!e.partnerId || !dir.accepts(e.partnerId)) continue;
      const works = worksOf(e, mode).filter((w) => wanted.has(w));
      for (const l of linesOn(e, prefixes)) for (const work of works) add(get(work, e.partnerId, l.account), l);
    }
  };
  each(before, (pair, l) => (pair.opening += l.debit - l.credit));
  each(period, (pair, l) => pair.lines.push(l));
  // Số dư đầu kỳ gắn với hợp đồng (công trình chưa có ô này).
  if (mode === 'contract' && hasOpening(params)) {
    for (const o of openingStore.partners) {
      if (o.kind !== 'employee' || !startsWithAny(o.accountNo, prefixes) || !dir.accepts(o.partnerId)) continue;
      for (const d of o.details) {
        for (const contract of new Set([d.salesContract, d.purchaseContract].map((c) => c.trim()).filter(Boolean))) {
          if (wanted.has(contract)) get(contract, o.partnerId, o.accountNo).opening += d.debit - d.credit;
        }
      }
    }
  }
  return [...pairs.values()].filter((p) => Math.round(p.opening) !== 0 || p.lines.length > 0);
}

/** Tài khoản của báo cáo: tài khoản đã chọn, không thì mọi tài khoản theo dõi nhân viên. */
const employeeAccounts = (dir: Directory, params: ReportParams) => (params.accountNo ? [params.accountNo] : accountCodesOf(dir, ['employee']));

async function employeeWorkDetail(data: Data, params: ReportParams): Promise<ReportResult> {
  const mode = params.statBy === 'contract' ? 'contract' : 'project';
  const dir = await directory(params, 'employee');
  const prefixes = employeeAccounts(dir, params);
  const pairs = workPairs(data, params, dir, prefixes, mode, new Set(params.workCodes)).sort(
    (a, b) => a.work.localeCompare(b.work, 'vi') || (dir.objects.get(a.partnerId)?.name ?? '').localeCompare(dir.objects.get(b.partnerId)?.name ?? '', 'vi') || a.account.localeCompare(b.account),
  );
  const columns: ReportColumn[] = [
    day('date', 'Ngày hạch toán', 95),
    day('docDate', 'Ngày chứng từ', 95),
    text('docNo', 'Số chứng từ', 105, { link: true }),
    text('description', 'Diễn giải', 290),
    text('counter', 'TK đối ứng', 85),
    amount('debit', 'Nợ', 125, { group: 'Phát sinh' }),
    amount('credit', 'Có', 125, { group: 'Phát sinh' }),
    amount('balanceDebit', 'Nợ', 125, { group: 'Số dư', sum: false }),
    amount('balanceCredit', 'Có', 125, { group: 'Số dư', sum: false }),
  ];
  const label = mode === 'contract' ? 'Hợp đồng/dự án' : 'Công trình';
  // [GIẢ ĐỊNH] MISA chưa có ảnh có số liệu: mỗi công trình (hợp đồng) một nhóm, trong đó mỗi nhân viên một nhóm con.
  const groups = pairs.map((pair): ReportGroup => {
    const id = `${pair.work}|${pair.partnerId}|${pair.account}`;
    const rows = ledgerRows(id, { partnerId: pair.partnerId, account: pair.account, opening: pair.opening, lines: pair.lines }, (l) => ({
      date: l.e.date,
      docDate: l.e.source.docDate,
      docNo: l.e.source.docNo,
      description: l.e.source.description,
      counter: l.counter,
    }));
    return {
      id,
      rows,
      parent: {
        id,
        title: `Nhân viên : ${dir.objects.get(pair.partnerId)?.name ?? ''} (${pair.account})`,
        parent: { id: pair.work, title: `${label} : ${pair.work}` },
      },
    };
  });
  const account = params.accountNo || '<<Tất cả>>';
  return table(`Chi tiết ${EMPLOYEE_TITLE} theo ${workTitle(mode)}`, `Tài khoản: ${account}; ${rangeText(params.from, params.to)}`, columns, groups);
}

const closeCells = (opening: number, debit: number, credit: number): Cells => {
  const open = sides(opening);
  const close = sides(opening + debit - credit);
  return { openDebit: open.debit, openCredit: open.credit, debit, credit, closeDebit: close.debit, closeCredit: close.credit };
};
const balanceColumns = (first: ReportColumn[]): ReportColumn[] => [
  ...first,
  amount('openDebit', 'Nợ', 110, { group: 'Đầu kỳ' }),
  amount('openCredit', 'Có', 110, { group: 'Đầu kỳ' }),
  amount('debit', 'Nợ', 110, { group: 'Phát sinh' }),
  amount('credit', 'Có', 110, { group: 'Phát sinh' }),
  amount('closeDebit', 'Nợ', 110, { group: 'Cuối kỳ' }),
  amount('closeCredit', 'Có', 110, { group: 'Cuối kỳ' }),
];

async function employeeSummary(data: Data, params: ReportParams): Promise<ReportResult> {
  const dir = await directory(params, 'employee');
  const prefixes = employeeAccounts(dir, params);
  const account = params.accountNo || '<<Tất cả>>';

  if (params.statBy === 'project' || params.statBy === 'contract') {
    const mode = params.statBy;
    const pairs = workPairs(data, params, dir, prefixes, mode, new Set(params.workCodes));
    const rows = [...groupBy(pairs, (p) => `${p.work}|${p.account}`)]
      .map(([key, own]) => ({ key, work: own[0]!.work, account: own[0]!.account, opening: sum(own, (p) => p.opening), debit: sum(own, (p) => sum(p.lines, (l) => l.debit)), credit: sum(own, (p) => sum(p.lines, (l) => l.credit)) }))
      .sort((a, b) => a.work.localeCompare(b.work, 'vi') || a.account.localeCompare(b.account))
      .map((r) => row(r.key, { work: r.work, account: r.account, ...closeCells(r.opening, r.debit, r.credit) }));
    return table(
      `Tổng hợp ${EMPLOYEE_TITLE} theo ${workTitle(mode)}`,
      `Tài khoản: ${account}; ${rangeText(params.from, params.to)}`,
      balanceColumns([text('work', mode === 'project' ? 'Tên công trình' : 'Tên hợp đồng', 280), text('account', 'Tài khoản', 90)]),
      rows.length ? [{ id: 'all', rows }] : NO_DATA,
    );
  }

  const rows = pairsOf(data, params, dir, prefixes)
    .map((pair) => {
      const o = dir.objects.get(pair.partnerId);
      return { pair, unit: dir.unitOf(o), code: o?.code ?? '', name: o?.name ?? '' };
    })
    .sort((a, b) => a.unit.localeCompare(b.unit, 'vi') || a.code.localeCompare(b.code) || a.pair.account.localeCompare(b.pair.account))
    .map(({ pair, unit, code, name }) =>
      row(`${pair.partnerId}|${pair.account}`, {
        unit,
        code,
        name,
        account: pair.account,
        ...closeCells(pair.opening, sum(pair.lines, (l) => l.debit), sum(pair.lines, (l) => l.credit)),
      }),
    );
  return table(
    `Tổng hợp ${EMPLOYEE_TITLE}`,
    `Tài khoản: ${account}; ${rangeText(params.from, params.to)}`,
    balanceColumns([text('unit', 'Tên đơn vị', 170), text('code', 'Mã nhân viên', 95), text('name', 'Tên nhân viên', 180), text('account', 'TK công nợ', 75)]),
    rows.length ? [{ id: 'all', rows }] : NO_DATA,
  );
}

const REPORTS: Record<DebtBookReportId, (data: Data, params: ReportParams) => ReportResult | Promise<ReportResult>> = {
  employeeWorkDetail,
  employeeSummary,
  objectLedger,
  partnerPaymentLedger,
  foreignPaymentLedger,
};

export const debtBookReportsDb = {
  async run(id: DebtBookReportId, params: ReportParams): Promise<ReportResult> {
    await delay(100);
    return REPORTS[id](await load(params), params);
  },
};
