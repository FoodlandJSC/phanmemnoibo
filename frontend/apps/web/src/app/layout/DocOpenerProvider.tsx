import { useCallback, useState, type ReactNode } from 'react';
import type { DocLink } from '@foodland/shared';
import { CashVoucherFormModal, type CashFormMode } from '@/features/cash/cash-vouchers';
import { SalesIssueFormModal, type IssueFormMode } from '@/features/inventory/stock-vouchers';
import { PurchaseOrderFormModal } from '@/features/purchasing/purchase-orders';
import { QuotationFormModal, type QuotationFormMode } from '@/features/sales/quotations';
import { SalesOrderFormModal, type SalesOrderFormMode } from '@/features/sales/sales-orders';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import { DocOpenerContext } from '@/shared/lib/docOpener';

type Mode = 'view' | 'edit' | 'create';
type Open =
  | ViewedDoc
  | { kind: 'quotation'; id: string | null; mode: QuotationFormMode }
  | { kind: 'salesOrder'; id: string | null; mode: SalesOrderFormMode }
  | { kind: 'purchaseOrder'; id: string | null; mode: Mode; formKey: number }
  | { kind: 'cashVoucher'; id: string | null; mode: CashFormMode; cash?: DocLink['cash'] }
  | { kind: 'stockSales'; id: string | null; mode: IssueFormMode };

const VIEWED = ['salesVoucher', 'purchaseVoucher', 'salesReturn', 'purchaseReturn'];
const isViewed = (doc: Open): doc is ViewedDoc => VIEWED.includes(doc.kind);

/**
 * Mở chứng từ liên quan (bấm vào số ở mục "Tham chiếu") ngay trên trang đang đứng, ở chế độ xem.
 * Dựng ở `app/` vì cần form của nhiều lĩnh vực, còn `shared` và các feature chỉ gọi `useOpenLinkedDoc`.
 */
export function DocOpenerProvider({ children }: { children: ReactNode }) {
  const [doc, setDoc] = useState<Open | null>(null);
  const open = useCallback((link: DocLink) => {
    // 'invoice' chưa có màn xem; các loại còn lại mở thẳng form của chúng.
    if (link.kind === 'invoice' || link.kind === 'stockReceipt' || link.kind === 'stockIssue')
      return;
    setDoc({ kind: link.kind, id: link.id, mode: 'view', formKey: 0, cash: link.cash } as Open);
  }, []);
  const close = () => setDoc(null);
  const navigate = (id: string) => setDoc((d) => d && ({ ...d, id } as Open));
  const changeMode = (mode: Mode) =>
    setDoc((d) => d && ({ ...d, mode, id: mode === 'create' ? null : d.id } as Open));

  return (
    <DocOpenerContext.Provider value={open}>
      {children}
      <DocViewer
        doc={doc && isViewed(doc) ? doc : null}
        onChange={(next) => setDoc(next)}
        onClose={close}
      />
      {doc?.kind === 'quotation' && (
        <QuotationFormModal
          mode={doc.mode}
          id={doc.id}
          onNavigate={navigate}
          onModeChange={changeMode}
          onClose={close}
        />
      )}
      {doc?.kind === 'salesOrder' && (
        <SalesOrderFormModal
          mode={doc.mode}
          id={doc.id}
          onNavigate={navigate}
          onModeChange={changeMode}
          onClose={close}
        />
      )}
      {doc?.kind === 'purchaseOrder' && (
        <PurchaseOrderFormModal
          mode={doc.mode}
          id={doc.id}
          formKey={doc.formKey}
          siblingIds={[]}
          onOpen={(mode, id = null) =>
            setDoc({ kind: 'purchaseOrder', mode, id, formKey: doc.formKey + 1 })
          }
          onClose={close}
        />
      )}
      {doc?.kind === 'cashVoucher' && (
        <CashVoucherFormModal
          mode={doc.mode}
          id={doc.id}
          kind={doc.cash?.kind ?? 'receipt'}
          method={doc.cash?.method}
          onNavigate={navigate}
          onModeChange={changeMode}
          onClose={close}
        />
      )}
      {doc?.kind === 'stockSales' && (
        <SalesIssueFormModal
          mode={doc.mode}
          id={doc.id}
          onNavigate={navigate}
          onModeChange={changeMode}
          onClose={close}
        />
      )}
    </DocOpenerContext.Provider>
  );
}
