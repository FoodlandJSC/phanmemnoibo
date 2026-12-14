import { uid, type AccountObjectKind, type BankOpeningRow, type OpeningOverview } from '@foodland/shared';
import { openingApi } from '../api/openingApi';
import { KIND_TEXT } from './kinds';

/** Mỗi tab của "Nhập số dư ban đầu" có một cách nhận file và áp số dư. */
export type BalanceScope = 'accounts' | 'banks' | AccountObjectKind;

/** Một dòng số dư: `ref` là số TK ngân hàng hoặc mã đối tượng (trống ở tab Số dư tài khoản). */
export interface BalanceLine {
  accountNo: string;
  ref: string;
  debit: number;
  credit: number;
}

export const lineKey = (line: BalanceLine) => `${line.accountNo}|${line.ref}`;

export const REF_TITLE: Record<BalanceScope, string> = {
  accounts: '',
  banks: 'Số TK ngân hàng',
  customer: 'Mã khách hàng',
  vendor: 'Mã nhà cung cấp',
  employee: 'Mã nhân viên',
};

/** Tiêu đề cột của file mẫu. */
export function templateHeader(scope: BalanceScope): string[] {
  return scope === 'accounts' ? ['Số tài khoản', 'Dư Nợ', 'Dư Có'] : ['Số tài khoản', REF_TITLE[scope], 'Dư Nợ', 'Dư Có'];
}

export const scopeNoun = (scope: BalanceScope) => (scope === 'accounts' ? 'tài khoản' : scope === 'banks' ? 'tài khoản ngân hàng' : KIND_TEXT[scope].noun);

/** Các dòng đang có số dư của tab. */
export function currentLines(scope: BalanceScope, overview: OpeningOverview | undefined): BalanceLine[] {
  if (!overview) return [];
  if (scope === 'accounts') return overview.accounts.map((a) => ({ accountNo: a.accountNo, ref: '', debit: a.debit, credit: a.credit }));
  if (scope === 'banks') return overview.banks.map((b) => ({ accountNo: b.accountNo, ref: b.bankAccountNo, debit: b.debit, credit: b.credit }));
  return overview.partners.filter((p) => p.kind === scope).map((p) => ({ accountNo: p.accountNo, ref: p.code, debit: p.debit, credit: p.credit }));
}

export const toCsv = (scope: BalanceScope, lines: BalanceLine[]) =>
  [templateHeader(scope), ...lines.map((l) => (scope === 'accounts' ? [l.accountNo, l.debit, l.credit] : [l.accountNo, l.ref, l.debit, l.credit]))]
    .map((row) => row.map((cell) => (/[";\n]/.test(String(cell)) ? `"${String(cell).replace(/"/g, '""')}"` : String(cell))).join(';'))
    .join('\r\n');

/** Tách một dòng CSV theo dấu chấm phẩy hoặc phẩy, có hỗ trợ ngoặc kép. */
function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === separator) {
      cells.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

/** "1.234.567", "1234567,5", "1,234,567" hoặc rỗng -> số; không đọc được -> NaN. */
export function parseAmount(text: string): number {
  const t = text.replace(/\s/g, '');
  if (!t) return 0;
  const commaIsDecimal = /,\d{1,2}$/.test(t) && !/\.\d{1,2}$/.test(t);
  const normalized = commaIsDecimal ? t.replace(/\./g, '').replace(',', '.') : t.replace(/[.,](?=\d{3}(\D|$))/g, '');
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : Number.NaN;
}

export interface ParsedFile {
  lines: BalanceLine[];
  errors: string[];
}

/** Đọc file CSV theo mẫu của tab; dòng đầu là tiêu đề. */
export function parseFile(scope: BalanceScope, text: string): ParsedFile {
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((r) => r.trim() !== '');
  const separator = (rows[0] ?? '').split(';').length >= (rows[0] ?? '').split(',').length ? ';' : ',';
  const width = templateHeader(scope).length;
  const lines: BalanceLine[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((row, i) => {
    const cells = splitLine(row, separator);
    const at = `Dòng ${i + 2}`;
    if (cells.length < width) return void errors.push(`${at}: thiếu cột (cần ${width} cột: ${templateHeader(scope).join(', ')}).`);
    const [accountNo = '', ...rest] = cells;
    const ref = scope === 'accounts' ? '' : (rest.shift() ?? '');
    const debit = parseAmount(rest[0] ?? '');
    const credit = parseAmount(rest[1] ?? '');
    if (!accountNo) errors.push(`${at}: chưa có số tài khoản.`);
    else if (scope !== 'accounts' && !ref) errors.push(`${at}: chưa có ${REF_TITLE[scope].toLowerCase()}.`);
    else if (!(debit >= 0) || !(credit >= 0)) errors.push(`${at}: dư Nợ, dư Có phải là số không âm.`);
    else lines.push({ accountNo, ref, debit, credit });
  });
  const seen = new Set<string>();
  for (const line of lines) {
    if (seen.has(lineKey(line))) errors.push(`Trùng dòng ${line.accountNo}${line.ref ? ` / ${line.ref}` : ''}: lấy dòng sau cùng.`);
    seen.add(lineKey(line));
  }
  return { lines: [...new Map(lines.map((l) => [lineKey(l), l])).values()], errors };
}

export interface ApplyResult {
  applied: number;
  problems: string[];
}

/**
 * Ghi các dòng vào số dư đầu kỳ, ghi đè dòng cùng tài khoản và mã. Dòng không tìm thấy tài khoản, mã, hoặc đối tượng đã nhập
 * chi tiết theo hóa đơn/đơn hàng thì bỏ qua và báo lại.
 */
export async function applyLines(
  scope: BalanceScope,
  lines: BalanceLine[],
  accounts: { code: string; hasChildren: boolean; trackObject: boolean; trackBankAccount: boolean; objectKind: AccountObjectKind; nature: string }[],
): Promise<ApplyResult> {
  const problems: string[] = [];
  let applied = 0;
  if (scope === 'accounts') {
    for (const line of lines) {
      const account = accounts.find((a) => a.code === line.accountNo);
      if (!account) problems.push(`TK ${line.accountNo}: không có trong hệ thống tài khoản.`);
      else if (account.hasChildren || account.nature === 'none') problems.push(`TK ${line.accountNo}: là tài khoản tổng hợp hoặc không có số dư.`);
      else if (account.trackObject || account.trackBankAccount) problems.push(`TK ${line.accountNo}: theo dõi theo đối tượng hoặc ngân hàng, nhập ở tab chi tiết.`);
      else {
        await openingApi.saveAccount(line.accountNo, { debit: line.debit, credit: line.credit });
        applied += 1;
      }
    }
    return { applied, problems };
  }
  if (scope === 'banks') {
    const rows: BankOpeningRow[] = await openingApi.bankEntries(lines[0]?.accountNo ?? '1121');
    for (const line of lines) {
      const same = rows.filter((r) => r.bankAccountNo === line.ref);
      if (!same.length) {
        problems.push(`TK ngân hàng ${line.ref}: không có trong danh mục.`);
        continue;
      }
      const target = same.find((r) => r.accountNo === line.accountNo) ?? same.find((r) => r.debit === 0 && r.credit === 0);
      if (target) Object.assign(target, { accountNo: line.accountNo, debit: line.debit, credit: line.credit });
      else rows.push({ ...same[0]!, id: `ob-${uid()}`, accountNo: line.accountNo, debit: line.debit, credit: line.credit });
      applied += 1;
    }
    if (applied) await openingApi.saveBanks(rows);
    return { applied, problems };
  }
  for (const accountNo of [...new Set(lines.map((l) => l.accountNo))]) {
    const account = accounts.find((a) => a.code === accountNo);
    if (!account || !account.trackObject || account.objectKind !== scope) {
      problems.push(`TK ${accountNo}: không theo dõi chi tiết theo ${scopeNoun(scope)}.`);
      continue;
    }
    const rows = await openingApi.partnerEntries(scope, accountNo);
    for (const line of lines.filter((l) => l.accountNo === accountNo)) {
      const row = rows.find((r) => r.code === line.ref);
      if (!row) problems.push(`${line.ref} (TK ${accountNo}): không có ${scopeNoun(scope)} này.`);
      else if (row.details.length || row.invoices.length) problems.push(`${line.ref} (TK ${accountNo}): đã nhập chi tiết, sửa trong hộp nhập số dư.`);
      else {
        row.debit = line.debit;
        row.credit = line.credit;
        applied += 1;
      }
    }
    await openingApi.savePartners(scope, accountNo, rows);
  }
  return { applied, problems };
}

/**
 * "Dữ liệu năm trước" mô phỏng `[GIẢ ĐỊNH]`: chưa có dữ liệu năm trước thật nên số cuối kỳ năm trước lấy từ số dư đang có, điều
 * chỉnh nhẹ theo mã dòng (kế toán chốt sổ năm trước có chỉnh), làm tròn nghìn đồng.
 */
export function previousYearOf(line: BalanceLine): BalanceLine {
  const hash = [...lineKey(line)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 9973, 7);
  const factor = [0.94, 0.96, 0.97, 0.98, 1.02, 1.03, 1.05, 1.06][hash % 8]!;
  const round = (value: number) => Math.round((value * factor) / 1000) * 1000;
  return { ...line, debit: round(line.debit), credit: round(line.credit) };
}
