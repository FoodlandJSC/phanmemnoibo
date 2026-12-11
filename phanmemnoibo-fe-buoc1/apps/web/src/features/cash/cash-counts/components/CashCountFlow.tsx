import { useState } from 'react';
import { CashCountFormModal, type CashCountFormMode } from './CashCountFormModal';
import { CashCountStartModal } from './CashCountStartModal';

type Step = { type: 'start' } | { type: 'form'; mode: CashCountFormMode; id: string | null; toDate: string };

/**
 * Luồng Kiểm kê quỹ: "Thêm" mở hộp "Kiểm kê quỹ" (đến ngày, loại tiền) rồi tới form Bảng kiểm kê quỹ.
 * Mở biên bản có sẵn thì vào thẳng form. Dùng cho trang Kiểm kê và menu trái Quỹ.
 */
export function CashCountFlow({
  initial,
  ids,
  onNavigate,
  onClose,
}: {
  initial: { mode: 'new' } | { mode: 'view' | 'edit'; id: string };
  ids?: string[];
  onNavigate?: (id: string) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>(() =>
    initial.mode === 'new' ? { type: 'start' } : { type: 'form', mode: initial.mode, id: initial.id, toDate: '' },
  );

  if (step.type === 'start') {
    return <CashCountStartModal onOk={(toDate) => setStep({ type: 'form', mode: 'create', id: null, toDate })} onCancel={onClose} />;
  }
  return (
    <CashCountFormModal
      mode={step.mode}
      id={step.id}
      toDate={step.toDate}
      ids={ids}
      onNavigate={(id) => {
        setStep((current) => (current.type === 'form' ? { ...current, id } : current));
        onNavigate?.(id);
      }}
      onModeChange={(mode) => setStep((current) => (current.type === 'form' ? { ...current, mode, id: mode === 'create' ? null : current.id } : current))}
      onAdd={() => setStep({ type: 'start' })}
      onClose={onClose}
    />
  );
}
