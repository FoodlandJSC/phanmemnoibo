import type { ImportRow } from '@foodland/shared';
import type { ImportField } from './specs';

const normalize = (text: unknown) =>
  String(text ?? '')
    .normalize('NFC')
    .toLocaleLowerCase('vi')
    .replace(/\(\*\)|[*:]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export interface ParsedImport {
  rows: ImportRow[];
  /** Tiêu đề có trong file nhưng không dùng. */
  ignored: string[];
  /** Không tìm được dòng tiêu đề có cột mã. */
  noHeader: boolean;
}

/** Ghép cột theo tiêu đề. Tiêu đề trùng thì cột sau nhận trường kế tiếp còn trống (khối đơn vị chuyển đổi). */
function mapColumns(headers: string[], fields: ImportField[]) {
  const taken = new Set<string>();
  const columns = new Map<number, string>();
  const ignored: string[] = [];
  headers.forEach((header, index) => {
    const name = normalize(header);
    if (!name) return;
    const field = fields.find((x) => !taken.has(x.key) && [x.header, ...(x.aliases ?? [])].some((a) => normalize(a) === name));
    if (!field) return void ignored.push(String(header).trim());
    taken.add(field.key);
    columns.set(index, field.key);
  });
  return { columns, ignored };
}

type Cells = (string | number)[];

/** Tiêu đề hai tầng (như báo cáo tồn kho): "Cuối kỳ" bên trên, "Số lượng" bên dưới ghép thành "Cuối kỳ - Số lượng". */
function headersAt(rows: Cells[], at: number) {
  const top = rows[at]!.map((c) => String(c ?? ''));
  const next = rows[at + 1]?.map((c) => String(c ?? '')) ?? [];
  const subs = next.filter((c) => /^(số lượng|giá trị)/.test(normalize(c))).length;
  if (subs < 2) return { headers: top, first: at + 1 };
  let group = '';
  const length = Math.max(top.length, next.length);
  const headers = Array.from({ length }, (_, i) => {
    if (top[i]) group = top[i]!;
    return next[i] ? `${group} - ${next[i]}` : (top[i] ?? '');
  });
  return { headers, first: at + 2 };
}

export function parseSheet(sheet: Cells[], fields: ImportField[]): ParsedImport {
  // Dòng tiêu đề: dòng có nhiều tên cột nhận ra nhất, trong đó phải có cột mã. File MISA có tên bảng phía trên.
  let best: { score: number; first: number; columns: Map<number, string>; ignored: string[] } | null = null;
  for (let at = 0; at < Math.min(sheet.length, 20); at++) {
    const { headers, first } = headersAt(sheet, at);
    const { columns, ignored } = mapColumns(headers, fields);
    if (![...columns.values()].includes('code')) continue;
    if (!best || columns.size > best.score) best = { score: columns.size, first, columns, ignored };
  }
  if (!best) return { rows: [], ignored: [], noHeader: true };

  const rows: ImportRow[] = [];
  for (let at = best.first; at < sheet.length; at++) {
    const values: ImportRow['values'] = {};
    for (const [index, key] of best.columns) {
      const cell = sheet[at]![index];
      if (cell !== undefined && cell !== '') values[key] = cell;
    }
    if (Object.keys(values).length) rows.push({ row: at + 1, values });
  }
  return { rows, ignored: best.ignored, noHeader: false };
}
