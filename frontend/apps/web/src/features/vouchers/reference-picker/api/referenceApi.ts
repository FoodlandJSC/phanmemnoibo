import type { ReferenceDoc } from '@foodland/shared';
import { http } from '@/shared/api/http';

export const referenceApi = {
  list: () => http.get<ReferenceDoc[]>('/references'),
};
