import { useQuery } from '@tanstack/react-query';
import type { DocLinkKind } from '@foodland/shared';
import { linkedDocsApi } from '../api/linkedDocsApi';

/** Chứng từ liên quan của một chứng từ đã lưu; chưa lưu (không có mã) thì không gọi. */
export function useLinkedDocs(kind: DocLinkKind, id: string | null | undefined) {
  return useQuery({
    queryKey: ['linked-docs', kind, id],
    queryFn: () => linkedDocsApi.list(kind, id!),
    enabled: Boolean(id),
    staleTime: 0,
  });
}
