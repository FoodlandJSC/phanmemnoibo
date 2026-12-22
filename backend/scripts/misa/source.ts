/** Đọc CSDL MISA (đã attach vào SQL Server tạm) và các hàm nhỏ dùng chung khi quy đổi. */
import { execFileSync } from 'node:child_process';

const container = process.env.MISA_CONTAINER ?? 'foodland-misa-tmp';
const source = process.env.MISA_DATABASE ?? 'misa';

export type Row = Record<string, any>;

/** Đọc một câu SELECT dưới dạng JSON (FOR JSON trả một dòng rất dài). Không ghi ra file. */
export function read(query: string): Row[] {
  const out = execFileSync(
    'docker',
    ['exec', '-i', container, 'bash', '-c', `cat > /tmp/q.sql; /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -P "$MSSQL_SA_PASSWORD" -d ${source} -y 0 -f 65001 -i /tmp/q.sql`],
    { input: `SET NOCOUNT ON;\nSELECT (${query} FOR JSON PATH) AS j;\n`, maxBuffer: 1024 * 1024 * 1024 },
  ).toString('utf8');
  const result = out.replace(/\r?\n/g, '').trim();
  if (!result || result === 'NULL') return [];
  return JSON.parse(result) as Row[];
}

export const text = (value: unknown, max = 255) => String(value ?? '').trim().slice(0, max);
export const num = (value: unknown) => Number(value ?? 0);
export const money = (value: number) => Math.round(value * 100) / 100;
export const day = (value: unknown) => (value ? String(value).slice(0, 10) : null);
export const chunks = <T>(list: T[], size = 500) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
export const rate = (v: unknown) => Math.min(Math.max(num(v), 0), 100);
/** MISA: -1 = không chịu thuế, trống = chưa khai; phần mềm để trống cả hai. */
export const vatRate = (v: unknown) => (v === undefined || v === null || num(v) < 0 ? null : num(v));
/** Phần mềm không nhận số âm: số âm chuyển sang bên đối ứng. */
export const sides = (debit: number, credit: number) => ({ debit: money(Math.max(debit, 0) + Math.max(-credit, 0)), credit: money(Math.max(credit, 0) + Math.max(-debit, 0)) });

export function groupBy<T>(list: T[], keyOf: (item: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of list) {
    const key = keyOf(item);
    const group = map.get(key);
    if (group) group.push(item);
    else map.set(key, [item]);
  }
  return map;
}

/** Cấp số, mã không trùng (không phân biệt hoa thường): trùng thì thêm đuôi -2, -3. */
export function uniqueCodes(taken = new Set<string>()) {
  return (value: string) => {
    let code = value;
    for (let n = 2; taken.has(code.toLocaleLowerCase('vi')); n++) code = `${value}-${n}`;
    taken.add(code.toLocaleLowerCase('vi'));
    return code;
  };
}

export const notes: Record<string, number> = {};
export const note = (key: string, n = 1) => (notes[key] = (notes[key] ?? 0) + n);
