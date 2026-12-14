import type { AccountObject } from '@foodland/shared';

/** Dòng của lưới danh sách; dòng tổng ghim ở đáy có thêm `totalLabel`. */
export type AccountObjectRow = AccountObject & { totalLabel?: string };

export interface AccountObjectColumnContext {
  formatGroups: (codes: string[]) => string;
  onToggleActive: (object: AccountObject) => void;
}
