import { lazy, Suspense } from 'react';

/** Thư viện biểu đồ nặng nên chỉ nạp khi mở trang này. */
const Page = lazy(() => import('./FinanceAnalysisPage'));

export function FinanceAnalysisRoute() {
  return (
    <Suspense fallback={<div className="fa-loading">Đang mở trang phân tích...</div>}>
      <Page />
    </Suspense>
  );
}
