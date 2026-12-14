// Sau kysely-codegen: NUMERIC là number (khớp pg type parser ở src/db/client.ts), BIGINT là string.
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'src/db/schema.ts';
let text = readFileSync(file, 'utf8');
text = text.replace(/export type Numeric = ColumnType<string, number \| string, number \| string>;/, 'export type Numeric = ColumnType<number, number | string, number | string>;');
writeFileSync(file, text);
console.log('Đã chỉnh kiểu Numeric trong', file);
