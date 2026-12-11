import type { AccountObject } from '@foodland/shared';
import { AccountObjectFormModal } from '@/features/catalog/account-objects';

interface CustomerFormModalProps {
  onClose: () => void;
  onSaved?: (customer: AccountObject) => void;
}

/** Form thêm nhanh khách hàng từ chứng từ. */
export function CustomerFormModal(props: CustomerFormModalProps) {
  return <AccountObjectFormModal role="customer" mode="create" {...props} />;
}
