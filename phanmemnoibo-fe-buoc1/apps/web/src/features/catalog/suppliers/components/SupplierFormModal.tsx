import type { AccountObject } from '@foodland/shared';
import { AccountObjectFormModal } from '@/features/catalog/account-objects';

interface SupplierFormModalProps {
  onClose: () => void;
  onSaved?: (supplier: AccountObject) => void;
}

/** Form thêm nhanh nhà cung cấp từ chứng từ. */
export function SupplierFormModal(props: SupplierFormModalProps) {
  return <AccountObjectFormModal role="vendor" mode="create" {...props} />;
}
