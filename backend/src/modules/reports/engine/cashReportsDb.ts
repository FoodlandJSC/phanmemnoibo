/**
 * Mô phỏng backend của Quỹ và Ngân hàng → Báo cáo. Không có bảng riêng: tính từ phiếu thu, chi, chuyển tiền nội bộ,
 * chứng từ bán, mua trả tiền ngay, số dư đầu kỳ và công nợ.
 */
import {
  type CashKind,
  type CashListRow,
  type CashReportId,
  type DebtDoc,
  type DebtKind,
  type ISODate,
  type ReportColumn,
  type ReportGroup,
  type ReportParams,
  type ReportResult,
  type ReportRow,
} from '@foodland/shared';
import dayjs from './lib/dayjs';
import { fmtDate, ISO_DATE } from './lib/format';
import { periodLabel } from './lib/period';
import { bankAccountsDb } from './source';
import { cashDb } from './source';
import { cashStore } from './source';
import { debtsDb } from './source';
import { delay } from './delay';
import { openingStore } from './source';
import { cashFlowItemsDb } from './source';
import { col, date, groupBy, money, sum } from './reportColumns';

const NO_BANK = 'Chưa gắn tài khoản ngân hàng';
const NO_ITEM = '<<Chưa chọn mục thu/chi>>';

/** Một dòng tiền vào hoặc ra của một tài khoản tiền. */
interface Move {
  id: string;
  transfer: boolean;
  method: CashListRow['method'];
  kind: CashKind;
  postingDate: ISODate;
  voucherDate: ISODate;
  voucherNo: string;
  partner: string;
  description: string;
  /** TK tiền (111x, 112x) và TK đối ứng. */
  account: string;
  counter: string;
  in: number;
  out: number;
  bankAccountId: string | null;
  currency: string;
  /** Thứ tự lập (càng lớn càng sau). */
  order: number;
  doc: NonNullable<ReportRow['doc']>;
  /** Mã mục thu/chi. */
  item: string;
  /** Người nộp, người nhận ghi trên phiếu; không có thì lấy tên đối tượng. */
  person: string;
  /** Tên chứng từ: Phiếu thu, Phiếu chi... */
  docLabel: string;
}

/** [GIẢ ĐỊNH] Chứng từ bán, mua trả tiền ngay không có ô mục thu/chi nên xếp vào mục đúng bản chất. */
const ITEM_OF_SOURCE: Partial<Record<CashListRow['source'], string>> = { salesVoucher: '100', purchaseVoucher: '200' };

function moves(): Move[] {
  const rows = cashDb.rows();
  const vouchers = new Map(cashStore.vouchers.map((v) => [v.id, v]));
  return rows.flatMap((row, index): Move[] => {
    const voucher = row.source === 'cash' ? vouchers.get(row.id) : undefined;
    const transfer = row.source === 'bankTransfer';
    const doc: Move['doc'] =
      row.source === 'cash'
        ? { kind: 'cashVoucher', id: row.id, cash: { kind: row.kind, method: row.method } }
        : { kind: row.source, id: row.id };
    const base = {
      transfer,
      method: row.method,
      postingDate: row.postingDate,
      voucherDate: row.voucherDate,
      voucherNo: row.voucherNo,
      currency: voucher?.currencyCode ?? 'VND',
      order: rows.length - index,
      doc,
      docLabel: row.docLabel,
    };
    return row.lines.flatMap((line, i): Move[] => {
      const side = (kind: CashKind, bankAccountId: string | null): Move => ({
        ...base,
        id: `${row.id}|${line.id}|${kind}`,
        kind,
        partner: line.partnerName || row.partnerName,
        description: line.description || row.description,
        account: kind === 'receipt' ? line.debitAccount : line.creditAccount,
        counter: kind === 'receipt' ? line.creditAccount : line.debitAccount,
        in: kind === 'receipt' ? line.amount : 0,
        out: kind === 'payment' ? line.amount : 0,
        bankAccountId,
        item: voucher?.lines[i]?.incomeExpenseItem ?? ITEM_OF_SOURCE[row.source] ?? '',
        person: voucher?.person || row.partnerName || line.partnerName,
      });
      // Chuyển tiền nội bộ: ra ở tài khoản đi, vào ở tài khoản đến.
      if (transfer) return [side('payment', row.bankAccountId), side('receipt', row.toBankAccountId ?? null)];
      return [side(row.kind, row.bankAccountId)];
    });
  });
}

/** Theo ngày; trong ngày thu trước chi sau, hoặc theo thứ tự lập. */
const sortMoves = (list: Move[], byCreated: boolean) =>
  [...list].sort(
    (a, b) =>
      a.postingDate.localeCompare(b.postingDate) ||
      (byCreated ? a.order - b.order : (a.kind === 'receipt' ? 0 : 1) - (b.kind === 'receipt' ? 0 : 1) || a.voucherNo.localeCompare(b.voucherNo)),
  );

/** "Cộng gộp các bút toán giống nhau": cùng chứng từ, cùng tài khoản và đối tượng thì thành một dòng. */
function merged(list: Move[]): Move[] {
  const result = new Map<string, Move>();
  for (const move of list) {
    const key = [move.doc.id, move.kind, move.account, move.counter, move.partner, move.bankAccountId].join('|');
    const found = result.get(key);
    if (found) {
      found.in += move.in;
      found.out += move.out;
    } else result.set(key, { ...move });
  }
  return [...result.values()];
}

const inCurrency = (params: ReportParams) => (m: { currency: string }) => !params.currency || m.currency === params.currency;
/** Số dư đầu kỳ ban đầu ghi bằng VND. */
const openingCounts = (params: ReportParams) => !params.currency || params.currency === 'VND';
const flow = (list: Move[]) => sum(list, (m) => m.in - m.out);

type TableExtra = Partial<Omit<Extract<ReportResult, { kind: 'table' }>, 'kind' | 'columns' | 'groups'>>;
const table = (columns: ReportColumn[], groups: ReportGroup[], extra: TableExtra = {}): ReportResult => ({ kind: 'table', columns, groups, ...extra });
const amount = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => money(key, title, { width, parens: true, ...extra });
/** Số dư: không cộng dồn được. */
const balance = (key: string, title: string, width: number, extra: Partial<ReportColumn> = {}) => amount(key, title, width, { sum: false, ...extra });
const day = (key: string, title: string, width: number) => ({ ...date(key, title), width });

/* ---------- Sổ quỹ tiền mặt ---------- */

function cashLedger(params: ReportParams): ReportResult {
  const picked = (account: string) => !params.accountCodes.length || params.accountCodes.some((code) => account.startsWith(code));
  const own = moves().filter((m) => m.method === 'cash' && !m.transfer && picked(m.account) && inCurrency(params)(m));
  const initial = openingCounts(params) ? sum(openingStore.accounts.filter((a) => a.accountNo.startsWith('111') && picked(a.accountNo)), (a) => a.debit - a.credit) : 0;
  const opening = initial + flow(own.filter((m) => m.postingDate < params.from));
  const inPeriod = sortMoves(own.filter((m) => m.postingDate >= params.from && m.postingDate <= params.to), params.sortByCreated);
  let running = opening;
  const rows: ReportRow[] = [
    { id: 'open', strong: true, cells: { description: 'Số tồn đầu kỳ', account: '111', debit: 0, credit: 0, balance: opening } },
    ...(params.merge ? merged(inPeriod) : inPeriod).map((m): ReportRow => {
      running += m.in - m.out;
      return {
        id: m.id,
        doc: m.doc,
        cells: {
          date: m.postingDate,
          receiptNo: m.kind === 'receipt' ? m.voucherNo : '',
          paymentNo: m.kind === 'payment' ? m.voucherNo : '',
          partner: m.partner,
          description: m.description,
          account: m.account,
          counter: m.counter,
          debit: m.in,
          credit: m.out,
          balance: running,
        },
      };
    }),
  ];
  const group = 'Số phát sinh';
  return table(
    [
      day('date', 'Ngày hạch toán', 86),
      col('receiptNo', 'Số phiếu thu', { width: 90, link: true }),
      col('paymentNo', 'Số phiếu chi', { width: 90, link: true }),
      col('partner', 'Tên đối tượng', { width: 200 }),
      col('description', 'Diễn giải', { width: 250 }),
      col('account', 'Tài khoản', { width: 60 }),
      col('counter', 'TK đối ứng', { width: 60 }),
      amount('debit', 'Nợ', 110, { group }),
      amount('credit', 'Có', 110, { group }),
      balance('balance', 'Số tồn', 120),
    ],
    [{ id: 'all', rows }],
    { totals: { balance: running } },
  );
}

/* ---------- Sổ quỹ của thủ quỹ ---------- */

/** [GIẢ ĐỊNH] Phần mềm chưa tách bước thủ quỹ ghi sổ nên lấy mọi phiếu thu, chi tiền mặt, như sổ kế toán. */
function cashierLedger(params: ReportParams): ReportResult {
  const own = moves().filter((m) => m.method === 'cash' && !m.transfer && inCurrency(params)(m));
  const initial = openingCounts(params) ? sum(openingStore.accounts.filter((a) => a.accountNo.startsWith('111')), (a) => a.debit - a.credit) : 0;
  const opening = initial + flow(own.filter((m) => m.postingDate < params.from));
  let running = opening;
  const rows: ReportRow[] = [
    { id: 'open', strong: true, cells: { description: 'Số dư đầu kỳ', in: 0, out: 0, balance: opening } },
    ...sortMoves(own.filter((m) => m.postingDate >= params.from && m.postingDate <= params.to), false).map((m): ReportRow => {
      running += m.in - m.out;
      return {
        id: m.id,
        doc: m.doc,
        cells: {
          date: m.postingDate,
          voucherDate: m.voucherDate,
          receiptNo: m.kind === 'receipt' ? m.voucherNo : '',
          paymentNo: m.kind === 'payment' ? m.voucherNo : '',
          description: m.description,
          in: m.in,
          out: m.out,
          balance: running,
          person: m.person,
          docType: m.docLabel,
        },
      };
    }),
  ];
  return table(
    [
      day('date', 'Ngày ghi sổ', 90),
      day('voucherDate', 'Ngày chứng từ', 90),
      col('receiptNo', 'Thu', { group: 'Số hiệu chứng từ', width: 90, link: true }),
      col('paymentNo', 'Chi', { group: 'Số hiệu chứng từ', width: 90, link: true }),
      col('description', 'Diễn giải', { width: 220 }),
      amount('in', 'Thu', 110, { group: 'Số tiền' }),
      amount('out', 'Chi', 110, { group: 'Số tiền' }),
      balance('balance', 'Tồn', 120, { group: 'Số tiền' }),
      col('person', 'Người nhận/Người nộp', { width: 170 }),
      col('docType', 'Loại chứng từ', { width: 130 }),
      col('note', 'Ghi chú', { width: 130 }),
    ],
    [{ id: 'all', rows }],
    { subtitle: `Loại tiền: ${params.currency || 'Tổng hợp'}; ${periodLabel(params.from, params.to)}` },
  );
}

/* ---------- Ngân hàng ---------- */

/** Phát sinh và số dư đầu kỳ của từng tài khoản ngân hàng, theo TK kế toán đang chọn. */
async function bankBooks(params: ReportParams) {
  const accounts = await bankAccountsDb.list();
  const own = moves().filter((m) => m.method === 'bank' && m.account.startsWith(params.accountNo) && inCurrency(params)(m));
  const openings = openingCounts(params) ? openingStore.banks.filter((b) => b.accountNo.startsWith(params.accountNo)) : [];
  const known = new Set(accounts.map((a) => a.id));
  const book = (id: string | null) => {
    const list = own.filter((m) => (id ? m.bankAccountId === id : !m.bankAccountId || !known.has(m.bankAccountId)));
    const initial = sum(openings.filter((b) => (id ? b.bankAccountId === id : !known.has(b.bankAccountId ?? ''))), (b) => b.debit - b.credit);
    const opening = initial + flow(list.filter((m) => m.postingDate < params.from));
    const inPeriod = list.filter((m) => m.postingDate >= params.from && m.postingDate <= params.to);
    const received = sum(inPeriod, (m) => m.in);
    const paid = sum(inPeriod, (m) => m.out);
    return { opening, moves: inPeriod, in: received, out: paid, closing: opening + received - paid };
  };
  return { accounts, book };
}

const UNASSIGNED_NOTE = `"${NO_BANK}": chứng từ bán, mua thanh toán chuyển khoản chưa ghi tài khoản nào.`;

async function bankLedger(params: ReportParams): Promise<ReportResult> {
  const { accounts, book } = await bankBooks(params);
  const picked = params.bankAccountId;
  const list = [
    ...accounts.filter((a) => !picked || a.id === picked).map((a) => ({ id: a.id as string | null, title: `${a.accountNumber} — ${a.bankName}` })),
    ...(picked ? [] : [{ id: null, title: NO_BANK }]),
  ];
  let closing = 0;
  const groups = list.flatMap(({ id, title }): ReportGroup[] => {
    const own = book(id);
    if (!own.moves.length && !own.opening) return [];
    const sorted = sortMoves(own.moves, params.sortByCreated);
    let running = own.opening;
    const rows: ReportRow[] = [
      { id: `${id}|open`, strong: true, cells: { description: 'Số dư đầu kỳ', in: 0, out: 0, balance: own.opening } },
      ...(params.merge ? merged(sorted) : sorted).map((m): ReportRow => {
        running += m.in - m.out;
        return {
          id: m.id,
          doc: m.doc,
          cells: { posting: m.postingDate, date: m.voucherDate, voucherNo: m.voucherNo, partner: m.partner, description: m.description, counter: m.counter, in: m.in, out: m.out, balance: running },
        };
      }),
    ];
    closing += own.closing;
    const key = id ?? 'none';
    return [{ id: key, rows, parent: { id: key, title: `Tài khoản ngân hàng: ${title} (${rows.length - 1})`, totals: { in: own.in, out: own.out, balance: own.closing } } }];
  });
  return table(
    [
      day('posting', 'Ngày hạch toán', 86),
      day('date', 'Ngày chứng từ', 86),
      col('voucherNo', 'Số chứng từ', { width: 95, link: true }),
      col('partner', 'Tên đối tượng', { width: 200 }),
      col('description', 'Diễn giải', { width: 250 }),
      col('counter', 'TK đối ứng', { width: 60 }),
      amount('in', 'Thu', 120),
      amount('out', 'Chi', 120),
      balance('balance', 'Tồn', 130),
    ],
    groups,
    { totals: { balance: closing }, note: groups.some((g) => g.id === 'none') ? UNASSIGNED_NOTE : undefined },
  );
}

async function bankBalances(params: ReportParams): Promise<ReportResult> {
  const { accounts, book } = await bankBooks(params);
  const row = (id: string, bank: string, holder: string, account: string, own: ReturnType<typeof book>): ReportRow => ({
    id,
    cells: { bank, holder, account, opening: own.opening, debit: own.in, credit: own.out, closing: own.closing },
  });
  const rows = accounts.map((a) => row(a.id, a.bankName, a.holder, a.accountNumber, book(a.id)));
  const other = book(null);
  const hasOther = other.opening !== 0 || other.moves.length > 0;
  if (hasOther) rows.push(row('none', '', '', NO_BANK, other));
  return table(
    [
      col('bank', 'Tên ngân hàng', { width: 220 }),
      col('holder', 'Chủ tài khoản', { width: 210 }),
      col('account', 'Tài khoản ngân hàng', { width: 200 }),
      amount('opening', 'Số dư đầu kỳ', 135),
      amount('debit', 'Phát sinh Nợ', 135),
      amount('credit', 'Phát sinh Có', 135),
      amount('closing', 'Số dư cuối kỳ', 150),
    ],
    [{ id: 'all', rows }],
    { note: hasOther ? UNASSIGNED_NOTE : undefined },
  );
}

/* ---------- Dự báo thu, chi công nợ ---------- */

const totalMoney = async (asOf: ISODate) => (await cashDb.balance('cash', asOf)) + (await cashDb.balance('bank', asOf));

interface Due {
  doc: DebtDoc;
  partner: string;
  payDate: ISODate;
  value: number;
}

/**
 * Hóa đơn còn nợ hôm nay. [GIẢ ĐỊNH] Tiền trả trước, giảm trừ chưa đối trừ của đối tượng được trừ vào hóa đơn đến hạn sớm
 * nhất: tiền đó đã nằm trong quỹ (hoặc không còn phải trả) nên không được tính thu, chi lần nữa.
 */
async function dues(kind: DebtKind, asOf: ISODate): Promise<Due[]> {
  const rows = await debtsDb.list(kind, asOf);
  return rows.flatMap((row) => {
    let prepaid = sum(row.docs, (d) => d.other);
    return row.docs
      .filter((d) => d.outstanding > 0)
      .map((doc) => ({ doc, partner: row.name, payDate: doc.dueDate ?? doc.voucherDate }))
      .sort((a, b) => a.payDate.localeCompare(b.payDate))
      .flatMap((x): Due[] => {
        const used = Math.min(prepaid, x.doc.outstanding);
        prepaid -= used;
        const value = x.doc.outstanding - used;
        return value > 0 ? [{ ...x, value }] : [];
      });
  });
}

async function cashForecast(params: ReportParams): Promise<ReportResult> {
  const today = dayjs().format(ISO_DATE);
  const [onHand, receivable, payable] = await Promise.all([totalMoney(today), dues('receivable', today), dues('payable', today)]);
  const list = [...receivable.map((d) => ({ ...d, in: d.value, out: 0 })), ...payable.map((d) => ({ ...d, in: 0, out: d.value }))]
    .filter((d) => d.payDate <= params.to)
    .sort((a, b) => a.payDate.localeCompare(b.payDate) || a.doc.voucherNo.localeCompare(b.doc.voucherNo));
  let running = onHand;
  const rows: ReportRow[] = [
    { id: 'now', strong: true, cells: { description: 'Số tồn quỹ đến hiện tại', in: 0, out: 0, balance: onHand } },
    ...list.map((d): ReportRow => {
      running += d.in - d.out;
      return {
        // Bán và mua đánh số riêng nên khóa dòng cần kèm chiều thu/chi và loại chứng từ.
        id: `${d.in ? 'thu' : 'chi'}|${d.doc.docKind}|${d.doc.docId}|${d.doc.id}`,
        doc: { kind: d.doc.docKind, id: d.doc.docId },
        cells: { payDate: d.payDate, date: d.doc.voucherDate, voucherNo: d.doc.voucherNo, due: d.doc.dueDate, description: d.partner, in: d.in, out: d.out, balance: running },
      };
    }),
  ];
  return table(
    [
      day('payDate', 'Ngày thanh toán', 92),
      day('date', 'Ngày chứng từ', 92),
      col('voucherNo', 'Số chứng từ', { width: 110, link: true }),
      day('due', 'Hạn thanh toán', 92),
      col('description', 'Diễn giải', { width: 320 }),
      amount('in', 'Thu', 135),
      amount('out', 'Chi', 135),
      balance('balance', 'Tồn', 150),
    ],
    [{ id: 'all', rows }],
    { totals: { balance: running }, note: 'Công nợ còn lại đến hôm nay; tiền trả trước chưa đối trừ đã trừ vào hóa đơn đến hạn sớm nhất.' },
  );
}

/* ---------- Dòng tiền ---------- */

/**
 * [GIẢ ĐỊNH] Kỳ trước là khoảng liền trước kỳ này: kỳ bắt đầu từ ngày 1 thì lấy đủ số tháng liền trước, kỳ khác lấy
 * đúng bằng số ngày. Nhờ vậy tồn cuối kỳ trước bằng tồn đầu kỳ này.
 */
export function previousPeriod(from: ISODate, to: ISODate): { from: ISODate; to: ISODate } {
  const start = dayjs(from);
  const end = start.subtract(1, 'day');
  const months = (dayjs(to).year() - start.year()) * 12 + dayjs(to).month() - start.month() + 1;
  const begin = start.date() === 1 ? start.subtract(months, 'month') : end.subtract(dayjs(to).diff(start, 'day'), 'day');
  return { from: begin.format(ISO_DATE), to: end.format(ISO_DATE) };
}

async function cashFlow(params: ReportParams): Promise<ReportResult> {
  const items = new Map((await cashFlowItemsDb.list()).map((i) => [i.code, i.name]));
  const external = moves().filter((m) => !m.transfer);
  const periods = [previousPeriod(params.from, params.to), { from: params.from, to: params.to }];
  const data = await Promise.all(
    periods.map(async ({ from, to }) => {
      const list = external.filter((m) => m.postingDate >= from && m.postingDate <= to);
      const opening = await totalMoney(dayjs(from).subtract(1, 'day').format(ISO_DATE));
      const received = sum(list, (m) => m.in);
      const paid = sum(list, (m) => m.out);
      return { list, opening, received, paid, closing: opening + received - paid };
    }),
  );
  const [prev, cur] = data as [(typeof data)[number], (typeof data)[number]];
  const total = (id: string, code: string, name: string, of: (d: typeof prev) => number): ReportRow => ({ id, strong: true, cells: { code, name, prev: of(prev), cur: of(cur) } });
  const details = (side: 'in' | 'out'): ReportRow[] => {
    const byItem = data.map((d) => groupBy(d.list.filter((m) => m[side] !== 0), (m) => m.item));
    const codes = [...new Set(byItem.flatMap((map) => [...map.keys()]))].sort((a, b) => (a || '~').localeCompare(b || '~'));
    return codes.map((code) => ({
      id: `${side}-${code}`,
      cells: { code, name: code ? (items.get(code) ?? code) : NO_ITEM, prev: sum(byItem[0]!.get(code) ?? [], (m) => m[side]), cur: sum(byItem[1]!.get(code) ?? [], (m) => m[side]) },
    }));
  };
  const heading = (label: string, p: { from: ISODate; to: ISODate }) => `${label} (${fmtDate(p.from)} – ${fmtDate(p.to)})`;
  return table(
    [
      col('code', 'Mã mục thu/chi', { width: 130 }),
      col('name', 'Tên mục thu/chi', { width: 420 }),
      balance('prev', heading('Kỳ trước', periods[0]!), 240),
      balance('cur', heading('Kỳ này', periods[1]!), 240),
    ],
    [
      {
        id: 'all',
        rows: [
          total('a', 'A', 'Tiền tồn đầu kỳ', (d) => d.opening),
          total('b', 'B', 'Thực thu', (d) => d.received),
          ...details('in'),
          total('c', 'C', 'Thực chi', (d) => d.paid),
          ...details('out'),
          total('d', 'D', 'Tiền tồn cuối kỳ', (d) => d.closing),
        ],
      },
    ],
    { note: 'Gồm tiền mặt và tiền gửi; chuyển tiền giữa các tài khoản của công ty không tính là thu, chi.' },
  );
}

const REPORTS: Record<CashReportId, (params: ReportParams) => ReportResult | Promise<ReportResult>> = {
  cashLedger,
  cashForecast,
  cashFlow,
  bankLedger,
  bankBalances,
  cashierLedger,
};

export const cashReportsDb = {
  async run(id: CashReportId, params: ReportParams): Promise<ReportResult> {
    await delay(100);
    return REPORTS[id](params);
  },
};
