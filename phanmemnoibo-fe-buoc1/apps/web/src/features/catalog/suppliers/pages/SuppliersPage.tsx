import { AccountObjectsPage } from '@/features/catalog/account-objects';
import { buildSupplierColumns } from '../config/columns';

export function SuppliersPage() {
  return <AccountObjectsPage role="vendor" buildColumns={buildSupplierColumns} />;
}
