import { useMemo } from 'react';
import type { Account, AccountObjectKind } from '@foodland/shared';

/** Tài khoản chi tiết (không có tài khoản con), đang theo dõi, theo đối tượng `kind` hoặc theo tài khoản ngân hàng. */
export function useDetailAccounts(accounts: Account[] | undefined, kind: AccountObjectKind | 'bank'): Account[] {
  return useMemo(() => {
    const all = accounts ?? [];
    const parents = new Set(all.map((a) => a.parentId));
    return all
      .filter((a) => a.isActive && !parents.has(a.id))
      .filter((a) => (kind === 'bank' ? a.trackBankAccount : a.trackObject && a.objectKind === kind))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts, kind]);
}
