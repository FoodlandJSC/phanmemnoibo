import type { ImportEntity, ImportRequest, ImportResult } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const importApi = {
  run: (entity: ImportEntity, request: ImportRequest) => http.post<ImportResult>(`/import/${entity}`, request),
};
