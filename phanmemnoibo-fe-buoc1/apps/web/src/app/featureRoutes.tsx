import type { ReactElement } from 'react';
import { PurchaseOrdersPage } from '@/features/purchasing/purchase-orders';

/**
 * Trang thật đã dựng, theo đường dẫn trong nav.tsx.
 * Đường dẫn nào chưa có ở đây sẽ hiện PlaceholderPage.
 * Khi dựng thêm chức năng: export trang từ index.ts của feature rồi đăng ký ở đây.
 */
export const featureRoutes: Record<string, ReactElement> = {
  '/mua-hang/don-mua-hang': <PurchaseOrdersPage />,
};
