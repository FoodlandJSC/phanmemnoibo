import type { ToolType, ToolTypeInput } from '@foodland/shared';
import { toolTypesDb } from '@/mocks/toolsDb';

/** Hiện trỏ vào dữ liệu giả; khi có backend thì thay bằng http client cùng chữ ký. */
export const toolTypesApi = {
  list: (): Promise<ToolType[]> => toolTypesDb.list(),
  create: (input: ToolTypeInput): Promise<ToolType> => toolTypesDb.create(input),
  update: (id: string, input: ToolTypeInput): Promise<ToolType> => toolTypesDb.update(id, input),
  setActive: (id: string, isActive: boolean): Promise<void> => toolTypesDb.setActive(id, isActive),
  remove: (id: string): Promise<void> => toolTypesDb.remove(id),
};
