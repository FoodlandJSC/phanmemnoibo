import { useState } from 'react';
import type { CashMethod } from '@foodland/shared';
import { BankTransferFormModal, type BankTransferFormMode } from './BankTransferFormModal';
import { BatchSettleModal } from './BatchSettleModal';
import { CashVoucherFormModal, type CashFormMode } from './CashVoucherFormModal';
import { LiabilityPayModal } from './LiabilityPayModal';
import { SettleModal } from './SettleModal';

/** Các hộp mở từ nút "Thêm" của trang Thu/chi tiền và từ menu trái (Quỹ, Bán hàng, Mua hàng). */
export type CashDialogKey = 'receipt' | 'payment' | 'collect' | 'collect-batch' | 'pay' | 'tax' | 'insurance' | 'transfer';

export const CASH_DIALOG_LABEL: Record<CashDialogKey, string> = {
  receipt: 'Thu tiền',
  collect: 'Thu tiền khách hàng',
  'collect-batch': 'Thu tiền khách hàng hàng loạt',
  payment: 'Chi tiền',
  pay: 'Trả tiền nhà cung cấp',
  tax: 'Nộp thuế',
  insurance: 'Nộp bảo hiểm',
  transfer: 'Chuyển tiền nội bộ',
};

/**
 * Chỉ mở hộp thoại trên trang đang đứng, không đổi trang hay bộ lọc của danh sách phía sau `[XÁC NHẬN]` 07/12/2026.
 * Nút nào cũng sinh phiếu thu/chi; lưới phía sau tự làm mới khi lưu.
 */
export function CashActionDialog({ dialog, method = 'cash', onClose }: { dialog: CashDialogKey | null; method?: CashMethod; onClose: () => void }) {
  const [form, setForm] = useState<{ mode: CashFormMode; id: string | null }>({ mode: 'create', id: null });
  const [transfer, setTransfer] = useState<{ mode: BankTransferFormMode; id: string | null }>({ mode: 'create', id: null });
  if (dialog === 'transfer') {
    return (
      <BankTransferFormModal
        mode={transfer.mode}
        id={transfer.id}
        onNavigate={(id) => setTransfer((current) => ({ ...current, id }))}
        onModeChange={(mode) => setTransfer((current) => ({ mode, id: mode === 'create' ? null : current.id }))}
        onClose={onClose}
      />
    );
  }
  if (dialog === 'collect' || dialog === 'pay') return <SettleModal kind={dialog} initialMethod={method} onClose={onClose} />;
  if (dialog === 'tax' || dialog === 'insurance') return <LiabilityPayModal kind={dialog} initialMethod={method} onClose={onClose} />;
  if (dialog === 'collect-batch') return <BatchSettleModal initialMethod={method} onClose={onClose} />;
  if (dialog === 'receipt' || dialog === 'payment') {
    return (
      <CashVoucherFormModal
        mode={form.mode}
        id={form.id}
        kind={dialog}
        method={method}
        onNavigate={(id) => setForm((current) => ({ ...current, id }))}
        onModeChange={(mode) => setForm((current) => ({ mode, id: mode === 'create' ? null : current.id }))}
        onClose={onClose}
      />
    );
  }
  return null;
}
