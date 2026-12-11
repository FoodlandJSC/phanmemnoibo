import { useRef, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Spin } from '@/shared/ui';
import { useSession } from '../hooks/useAuth';

/**
 * Chưa đăng nhập thì chuyển sang trang đăng nhập. Chỉ nhớ trang muốn vào khi mở thẳng đường dẫn;
 * vừa đăng xuất thì không nhớ, để người đăng nhập sau không vào trang của người trước.
 */
export function RequireAuth({ loginPath, children }: { loginPath: string; children: ReactNode }) {
  const { data: session, isPending } = useSession();
  const location = useLocation();
  const wasSignedIn = useRef(false);
  if (session) wasSignedIn.current = true;
  if (isPending) return <Spin className="login-loading" />;
  if (!session) {
    const state = wasSignedIn.current ? null : { from: location.pathname + location.search };
    return <Navigate to={loginPath} replace state={state} />;
  }
  return children;
}
