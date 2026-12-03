import { AccountObjectsPage } from '@/features/catalog/account-objects';
import { buildCustomerColumns } from '../config/columns';

export function CustomersPage() {
  return <AccountObjectsPage role="customer" buildColumns={buildCustomerColumns} />;
}
