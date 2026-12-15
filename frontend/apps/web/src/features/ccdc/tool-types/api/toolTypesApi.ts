import type { ToolType, ToolTypeInput } from '@foodland/shared';
import { http } from '@/shared/api/http';

const base = '/catalog/tool-types';
const path = (id: string) => `${base}/${encodeURIComponent(id)}`;

export const toolTypesApi = {
  list: () => http.get<ToolType[]>(base),
  create: (input: ToolTypeInput) => http.post<ToolType>(base, input),
  update: (id: string, input: ToolTypeInput) => http.put<ToolType>(path(id), input),
  setActive: (id: string, isActive: boolean) => http.put(`${path(id)}/active`, { isActive }),
  remove: (id: string) => http.delete(path(id)),
};
