/** Các danh mục nhóm "Khác" (ảnh MISA 08/12/2026). */
import type { ID, ISODate } from './common';

export interface InvoiceTemplate {
  id: ID;
  /** Mẫu số hóa đơn. */
  code: string;
  name: string;
  isActive: boolean;
}

/** Hình thức (phương thức) thanh toán in trên hóa đơn. */
export interface PaymentForm {
  id: ID;
  name: string;
  description: string;
}

export interface StatCode {
  id: ID;
  code: string;
  name: string;
  parentId: ID | null;
  description: string;
  isActive: boolean;
}

export type CashFlowKind = 'receipt' | 'payment';
export const CASH_FLOW_KIND_LABEL: Record<CashFlowKind, string> = { receipt: 'Mục thu', payment: 'Mục chi' };

/** Mục thu/chi, gắn trên dòng phiếu thu, chi. */
export interface CashFlowItem {
  id: ID;
  kind: CashFlowKind;
  code: string;
  name: string;
  parentId: ID | null;
  description: string;
  /** Là khoản phát sinh định kỳ hàng tháng. */
  recurring: boolean;
  isActive: boolean;
}

/** Một dòng biểu thuế (tiêu thụ đặc biệt hoặc tài nguyên). */
export interface TaxRate {
  id: ID;
  code: string;
  name: string;
  parentId: ID | null;
  unit: string;
  /** Thuế suất (%). */
  rate: number;
  /** Chỉ biểu thuế tài nguyên: giá tính thuế của tỉnh và của Bộ Tài chính. */
  provincePrice: number;
  ministryPrice: number;
  isActive: boolean;
}
export type TaxKind = 'special' | 'resource';

/** Cách đọc số tiền bằng chữ của một loại tiền. */
export interface MoneyReading {
  prefix: string;
  /** Đọc tên loại tiền. */
  name: string;
  /** Đọc phần cách thập phân. */
  separator: string;
  /** Đọc số tiền sau thập phân (đơn vị lẻ). */
  subUnit: string;
  /** Tỷ lệ chuyển đổi đơn vị lẻ, ví dụ 100. */
  ratio: number;
  suffix: string;
}

export interface CurrencyDenomination {
  id: ID;
  value: number;
  note: string;
}

export interface ExchangeRate {
  id: ID;
  buy: number;
  sell: number;
  effectiveDate: ISODate | '';
  updatedAt: string;
  note: string;
}

export interface Currency {
  id: ID;
  code: string;
  name: string;
  /** Phép tính quy đổi sang VND. */
  operator: '*' | '/';
  cashAccount: string;
  bankAccount: string;
  readingVi: MoneyReading;
  readingEn: MoneyReading;
  denominations: CurrencyDenomination[];
  rates: ExchangeRate[];
  isActive: boolean;
}

/** Tỷ giá có ngày hiệu lực gần nhất không sau `date` (chứng từ lấy tỷ giá này). */
export function rateAt(currency: Pick<Currency, 'rates'>, date: ISODate): ExchangeRate | undefined {
  return currency.rates
    .filter((r) => r.effectiveDate && r.effectiveDate <= date)
    .sort((a, b) => String(b.effectiveDate).localeCompare(String(a.effectiveDate)))[0];
}

/* ---------- Đọc số tiền bằng chữ ---------- */

const VI = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

/** Ba chữ số; `full` = đứng sau nhóm lớn hơn nên đọc cả "không trăm", "linh". */
function viTriple(n: number, full: boolean): string {
  const hundred = Math.floor(n / 100);
  const ten = Math.floor((n % 100) / 10);
  const unit = n % 10;
  const words: string[] = [];
  if (hundred > 0 || full) words.push(`${VI[hundred]} trăm`);
  if (ten === 1) words.push('mười');
  else if (ten > 1) words.push(`${VI[ten]} mươi`);
  else if (unit > 0 && words.length > 0) words.push('linh');
  if (unit === 1 && ten > 1) words.push('mốt');
  else if (unit === 5 && ten > 0) words.push('lăm');
  else if (unit > 0) words.push(VI[unit]!);
  return words.join(' ');
}

function viBelowBillion(n: number, full: boolean): string {
  const parts: string[] = [];
  const groups: [number, string][] = [[Math.floor(n / 1_000_000), ' triệu'], [Math.floor(n / 1000) % 1000, ' nghìn'], [n % 1000, '']];
  for (const [value, unit] of groups) {
    if (value > 0) parts.push(viTriple(value, full || parts.length > 0) + unit);
  }
  return parts.join(' ');
}

export function readNumberVi(n: number): string {
  const value = Math.floor(Math.abs(n));
  if (value === 0) return 'không';
  if (value < 1_000_000_000) return viBelowBillion(value, false);
  const rest = value % 1_000_000_000;
  return `${readNumberVi(Math.floor(value / 1_000_000_000))} tỷ${rest > 0 ? ` ${viBelowBillion(rest, true)}` : ''}`;
}

const EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function enTriple(n: number): string {
  const words: string[] = [];
  if (n >= 100) words.push(`${EN[Math.floor(n / 100)]} hundred`);
  const rest = n % 100;
  if (rest >= 20) words.push(EN_TENS[Math.floor(rest / 10)]! + (rest % 10 ? `-${EN[rest % 10]}` : ''));
  else if (rest > 0) words.push(EN[rest]!);
  return words.join(' ');
}

export function readNumberEn(n: number): string {
  const value = Math.floor(Math.abs(n));
  if (value === 0) return 'zero';
  const parts: string[] = [];
  const units: [number, string][] = [[1e12, ' trillion'], [1e9, ' billion'], [1e6, ' million'], [1e3, ' thousand'], [1, '']];
  let rest = value;
  for (const [size, unit] of units) {
    const group = Math.floor(rest / size);
    if (group > 0) parts.push(enTriple(group) + unit);
    rest %= size;
  }
  return parts.join(' ');
}

/** Ví dụ VND: "Một trăm hai mươi ba đồng chẵn." */
export function amountInWords(amount: number, reading: MoneyReading, language: 'vi' | 'en'): string {
  const read = language === 'vi' ? readNumberVi : readNumberEn;
  const ratio = reading.ratio > 0 ? reading.ratio : 100;
  const total = Math.round(Math.abs(amount) * ratio);
  const whole = Math.floor(total / ratio);
  const fraction = total - whole * ratio;
  let text = `${read(whole)} ${reading.name}`.trim();
  if (fraction > 0) text = [text, reading.separator, read(fraction), reading.subUnit].filter(Boolean).join(' ');
  // "chẵn" chỉ dùng khi không có phần lẻ.
  const suffix = fraction > 0 ? reading.suffix.replace(/^chẵn/, '').trim() : reading.suffix.trim();
  text = `${text}${suffix && !suffix.startsWith('.') ? ' ' : ''}${suffix}`;
  const withPrefix = `${reading.prefix} ${text}`.trim();
  return withPrefix.charAt(0).toUpperCase() + withPrefix.slice(1);
}

/** Cách đọc ngầm định ("Lấy ngầm định"). */
export function defaultReading(code: string, name: string, language: 'vi' | 'en'): MoneyReading {
  const known: Record<string, [MoneyReading, MoneyReading]> = {
    VND: [
      { prefix: '', name: 'đồng', separator: 'phẩy', subUnit: 'xu', ratio: 100, suffix: 'chẵn.' },
      { prefix: '', name: 'dong', separator: 'and', subUnit: 'xu', ratio: 100, suffix: '.' },
    ],
    USD: [
      { prefix: '', name: 'đô la Mỹ', separator: 'và', subUnit: 'xen', ratio: 100, suffix: 'chẵn.' },
      { prefix: '', name: 'US dollars', separator: 'and', subUnit: 'cents', ratio: 100, suffix: '.' },
    ],
  };
  const pair = known[code.toUpperCase()];
  if (pair) return { ...pair[language === 'vi' ? 0 : 1] };
  return language === 'vi'
    ? { prefix: '', name: name.toLowerCase(), separator: 'phẩy', subUnit: '', ratio: 100, suffix: '.' }
    : { prefix: '', name: code, separator: 'and', subUnit: '', ratio: 100, suffix: '.' };
}
