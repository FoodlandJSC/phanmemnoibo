import { useMemo } from 'react';
import { RolesPage } from '@/features/system/roles';
import { useUsers } from '@/features/system/users';

/** Ghép số người dùng của mỗi vai trò vào trang Vai trò và quyền. */
export function RolesRoute() {
  const { data } = useUsers();
  const userCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const user of data ?? []) counts[user.roleCode] = (counts[user.roleCode] ?? 0) + 1;
    return counts;
  }, [data]);
  return <RolesPage userCounts={userCounts} />;
}
