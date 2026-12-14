import type { Tool, ToolBulkRow, ToolInput, ToolSourceKind, ToolSourceLine, ToolSourceVoucher } from '@foodland/shared';
import { toolsDb } from '@/mocks/toolsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const toolsApi = {
  list: (): Promise<Tool[]> => toolsDb.list(),
  get: (id: string): Promise<Tool> => toolsDb.get(id),
  create: (input: ToolInput): Promise<Tool> => toolsDb.create(input),
  update: (id: string, input: ToolInput): Promise<Tool> => toolsDb.update(id, input),
  remove: (id: string): Promise<void> => toolsDb.remove(id),
  nextNo: (): Promise<string> => toolsDb.nextNo(),
  createMany: (rows: ToolBulkRow[]): Promise<Tool[]> => toolsDb.createMany(rows),
  nextCodes: (count: number, taken: { codes: string[]; voucherNos: string[] }): Promise<{ codes: string[]; voucherNos: string[] }> => toolsDb.nextCodes(count, taken),
  sourceLines: (kind: ToolSourceKind, from: string, to: string): Promise<ToolSourceLine[]> => toolsDb.sourceLines(kind, from, to),
  sourceVouchers: (from: string, to: string): Promise<ToolSourceVoucher[]> => toolsDb.sourceVouchers(from, to),
};
