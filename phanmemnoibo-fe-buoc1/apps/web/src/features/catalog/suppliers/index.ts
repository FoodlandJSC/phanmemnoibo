import { useAccountObjects } from '@/features/catalog/account-objects';

export const useSuppliers = () => useAccountObjects('vendor');
export { SuppliersPage } from './pages/SuppliersPage';
export { SupplierFormModal } from './components/SupplierFormModal';
export { supplierLookupColumns } from './config/columns';
