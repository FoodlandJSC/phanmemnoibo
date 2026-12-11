import { ReturnFormModal, type ReturnFormMode } from '@/features/purchasing/purchase-returns';
import { VoucherFormModal, usePurchaseVoucher, type VoucherFormMode } from '@/features/purchasing/purchase-vouchers';
import { SalesReturnFormModal, type SalesReturnFormMode } from '@/features/sales/sales-returns';
import { SalesVoucherFormModal, type SalesFormMode } from '@/features/sales/sales-vouchers';

/** Chứng từ đang mở xem: bán, mua, hàng bán hoặc hàng mua trả lại. */
export type ViewedDoc =
  | { kind: 'salesVoucher'; id: string | null; mode: SalesFormMode }
  | { kind: 'purchaseVoucher'; id: string | null; mode: VoucherFormMode }
  | { kind: 'salesReturn'; id: string | null; mode: SalesReturnFormMode }
  | { kind: 'purchaseReturn'; id: string | null; mode: ReturnFormMode };

const NO_IDS: string[] = [];

/** Mở form của chứng từ gốc từ nơi khác (Công nợ, Thu/chi tiền). `onChange` nhận trạng thái mới khi đổi chế độ. */
export function DocViewer({
  doc,
  onChange,
  onClose,
}: {
  doc: ViewedDoc | null;
  onChange: (doc: ViewedDoc) => void;
  onClose: () => void;
}) {
  const purchaseRecord = usePurchaseVoucher(doc?.kind === 'purchaseVoucher' ? doc.id : null);
  if (!doc) return null;
  const navigate = (id: string) => onChange({ ...doc, id } as ViewedDoc);
  const modeChange = (mode: 'view' | 'edit' | 'create') =>
    onChange({ kind: doc.kind, mode, id: mode === 'create' ? null : doc.id } as ViewedDoc);

  switch (doc.kind) {
    case 'salesVoucher':
      return <SalesVoucherFormModal mode={doc.mode} id={doc.id} ids={NO_IDS} onNavigate={navigate} onModeChange={modeChange} onClose={onClose} />;
    case 'purchaseVoucher':
      return (
        <VoucherFormModal
          mode={doc.mode}
          record={purchaseRecord.data}
          loading={purchaseRecord.isFetching}
          ids={NO_IDS}
          onNavigate={navigate}
          onModeChange={modeChange}
          onClose={onClose}
        />
      );
    case 'salesReturn':
      return <SalesReturnFormModal mode={doc.mode} id={doc.id} ids={NO_IDS} onNavigate={navigate} onModeChange={modeChange} onClose={onClose} />;
    case 'purchaseReturn':
      return <ReturnFormModal mode={doc.mode} id={doc.id} ids={NO_IDS} onNavigate={navigate} onModeChange={modeChange} onClose={onClose} />;
  }
}
