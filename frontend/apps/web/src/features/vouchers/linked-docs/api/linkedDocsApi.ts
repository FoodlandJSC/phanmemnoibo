import type { DocLink, DocLinkKind } from '@foodland/shared';
import { http, query } from '@/shared/api/http';

export const linkedDocsApi = {
  list: (kind: DocLinkKind, id: string) => http.get<DocLink[]>(`/references/links${query({ kind, id })}`),
};
