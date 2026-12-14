import type { ISODate, ToolStocktake, ToolStocktakeInput, ToolStocktakeLine } from '@foodland/shared';
import { toolStocktakesDb } from '@/mocks/toolStocktakesDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const toolStocktakesApi = {
  list: (): Promise<ToolStocktake[]> => toolStocktakesDb.list(),
  get: (id: string): Promise<ToolStocktake> => toolStocktakesDb.get(id),
  propose: (countDate: ISODate): Promise<ToolStocktakeLine[]> => toolStocktakesDb.propose(countDate),
  create: (input: ToolStocktakeInput): Promise<ToolStocktake> => toolStocktakesDb.create(input),
  update: (id: string, input: ToolStocktakeInput): Promise<ToolStocktake> => toolStocktakesDb.update(id, input),
  remove: (id: string): Promise<void> => toolStocktakesDb.remove(id),
  nextNo: (): Promise<string> => toolStocktakesDb.nextNo(),
};
