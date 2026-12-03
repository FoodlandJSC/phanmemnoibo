import type { ReactElement } from 'react';
import { CustomersPage } from '@/features/catalog/customers';
import { ItemCategoriesPage } from '@/features/catalog/item-categories';
import { ItemsPage } from '@/features/catalog/items';
import { PartnerGroupsPage } from '@/features/catalog/partner-groups';
import { SuppliersPage } from '@/features/catalog/suppliers';
import { UnitsPage } from '@/features/catalog/units';
import { PurchaseOrdersPage } from '@/features/purchasing/purchase-orders';

/**
 * Trang thật đã dựng, theo đường dẫn trong nav.tsx.
 * Đường dẫn nào chưa có ở đây sẽ hiện PlaceholderPage.
 * Khi dựng thêm chức năng: export trang từ index.ts của feature rồi đăng ký ở đây.
 */
export const featureRoutes: Record<string, ReactElement> = {
  '/mua-hang/don-mua-hang': <PurchaseOrdersPage />,
  '/danh-muc/vat-tu-hang-hoa': <ItemsPage />,
  '/danh-muc/nhom-vat-tu-hang-hoa-dich-vu': <ItemCategoriesPage />,
  '/danh-muc/don-vi-tinh': <UnitsPage />,
  '/danh-muc/khach-hang': <CustomersPage />,
  '/danh-muc/nha-cung-cap': <SuppliersPage />,
  '/danh-muc/nhom-khach-hang-nha-cung-cap': <PartnerGroupsPage />,
};
