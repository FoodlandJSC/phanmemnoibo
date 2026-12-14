import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AuditQuery } from '@foodland/shared';
import { auditLogApi } from '../api/auditLogApi';

const KEY = 'audit-log';

/** Nhật ký đổi sau mọi thao tác nên lần nào mở trang cũng tải lại. */
export const useAuditLog = (query: AuditQuery) =>
  useQuery({
    queryKey: [KEY, query],
    queryFn: () => auditLogApi.list(query),
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
  });
