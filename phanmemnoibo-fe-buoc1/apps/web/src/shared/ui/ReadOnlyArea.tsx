import type { ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import { useReadOnly } from '@/shared/auth/access';

const READ_ONLY = { classNames: { body: 'read-only-body' } };
const WRITABLE = { classNames: { body: '' } };

/** Hộp thoại mở trong vùng chỉ xem thì ô nhập và ô lưới không bấm được (xem `.read-only-body`). */
export function ReadOnlyArea({ children }: { children: ReactNode }) {
  return <ConfigProvider modal={useReadOnly() ? READ_ONLY : WRITABLE}>{children}</ConfigProvider>;
}
