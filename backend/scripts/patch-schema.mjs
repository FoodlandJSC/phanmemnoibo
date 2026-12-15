// Sau kysely-codegen:
//  - NUMERIC là number (khớp pg type parser ở src/db/client.ts), BIGINT là string.
//  - Cột kiểu DATE là chuỗi 'YYYY-MM-DD' (parser 1082), không phải Date. Codegen coi DATE và TIMESTAMPTZ cùng là Timestamp
//    nên ta dò các cột DATE trong db/migrations/*.sql rồi đổi sang DateOnly.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const file = 'src/db/schema.ts';
let text = readFileSync(file, 'utf8');
text = text.replace(/export type Numeric = ColumnType<string, number \| string, number \| string>;/, 'export type Numeric = ColumnType<number, number | string, number | string>;');

const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const pascal = (s) => camel(s).replace(/^./, (c) => c.toUpperCase());

const dateColumns = new Map(); // Interface -> Set(tên cột camelCase)
for (const name of readdirSync('db/migrations').filter((f) => f.endsWith('.sql')).sort()) {
  let table = null;
  for (const raw of readFileSync(`db/migrations/${name}`, 'utf8').split('\n')) {
    const line = raw.replace(/--.*$/, '');
    const create = /CREATE TABLE\s+(\w+)/i.exec(line);
    const alter = /ALTER TABLE\s+(\w+)/i.exec(line);
    if (create) table = create[1];
    else if (alter) table = alter[1];
    const col = /^\s*(?:ADD COLUMN\s+)?([a-z_][a-z0-9_]*)\s+DATE\b/i.exec(line);
    if (col && table && !/^(CONSTRAINT|PRIMARY|FOREIGN|CHECK|UNIQUE)$/i.test(col[1])) {
      const key = pascal(table);
      if (!dateColumns.has(key)) dateColumns.set(key, new Set());
      dateColumns.get(key).add(camel(col[1]));
    }
  }
}

let patched = 0;
for (const [iface, cols] of dateColumns) {
  const block = new RegExp(`(export interface ${iface} \\{\\n)([\\s\\S]*?)(\\n\\})`);
  text = text.replace(block, (_, head, body, tail) => {
    const next = body
      .split('\n')
      .map((line) => {
        const m = /^(\s+)(\w+):\s+(.*);$/.exec(line);
        if (!m || !cols.has(m[2]) || !m[3].includes('Timestamp')) return line;
        patched++;
        return `${m[1]}${m[2]}: ${m[3].replace(/Timestamp/g, 'DateOnly')};`;
      })
      .join('\n');
    return head + next + tail;
  });
}
if (!text.includes('export type DateOnly')) text = text.replace(/export type Numeric/, "/** Cột DATE: chuỗi 'YYYY-MM-DD'. */\nexport type DateOnly = ColumnType<string, string, string>;\n\nexport type Numeric");
writeFileSync(file, text);
console.log(`Đã chỉnh kiểu Numeric và ${patched} cột DATE trong ${file}`);
