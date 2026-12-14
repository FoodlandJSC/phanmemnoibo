import { useState } from 'react';
import dayjs from '@/shared/lib/dayjs';
import { Button, InputNumber, Modal, Select, useAppApi } from '@/shared/ui';
import { costAllocationsApi } from '../api/costAllocationsApi';
import { CostAllocationFormModal, type CostFormMode } from './CostAllocationFormModal';

type Step = { type: 'period' } | { type: 'form'; mode: CostFormMode; id: string | null; month: number; year: number };

/** Hộp "Chọn kỳ tính chi phí CCDC": Tháng, Năm. */
function PeriodModal({ onOk, onCancel }: { onOk: (month: number, year: number) => void; onCancel: () => void }) {
  const [month, setMonth] = useState(() => dayjs().month() + 1);
  const [year, setYear] = useState(() => dayjs().year());
  return (
    <Modal
      open
      title="Chọn kỳ tính chi phí CCDC"
      width={360}
      maskClosable={false}
      onCancel={onCancel}
      footer={[
        <Button key="ok" type="primary" onClick={() => onOk(month, year)}>
          Đồng ý
        </Button>,
        <Button key="cancel" onClick={onCancel}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <div className="cost-period">
        <span>Tháng</span>
        <Select aria-label="Tháng" value={month} onChange={setMonth} options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))} />
        <span>Năm</span>
        <InputNumber aria-label="Năm" min={2000} max={2100} value={year} onChange={(v) => v && setYear(v)} />
      </div>
    </Modal>
  );
}

/**
 * Luồng Phân bổ chi phí: chọn kỳ rồi tới chứng từ; tháng đã phân bổ thì mở chứng từ cũ, không lập trùng.
 * Dùng cho trang Phân bổ chi phí, menu trái và đường dẫn chứng từ ở Sổ theo dõi.
 */
export function CostAllocationFlow({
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
  const { message } = useAppApi();
  const [step, setStep] = useState<Step>(() => (initial.mode === 'new' ? { type: 'period' } : { type: 'form', mode: initial.mode, id: initial.id, month: 1, year: 2000 }));

  const start = async (month: number, year: number) => {
    const existing = await costAllocationsApi.findByPeriod(month, year);
    if (existing) {
      message.info(`Tháng ${month}/${year} đã phân bổ ở chứng từ ${existing.voucherNo}, mở chứng từ đó.`);
      setStep({ type: 'form', mode: 'view', id: existing.id, month, year });
      return;
    }
    const proposal = await costAllocationsApi.propose(month, year);
    if (proposal.items.length === 0) {
      message.info(`Không có CCDC nào cần phân bổ trong tháng ${month}/${year}.`);
      return;
    }
    setStep({ type: 'form', mode: 'create', id: null, month, year });
  };

  if (step.type === 'period') return <PeriodModal onOk={(month, year) => void start(month, year)} onCancel={onClose} />;
  return (
    <CostAllocationFormModal
      mode={step.mode}
      id={step.id}
      period={{ month: step.month, year: step.year }}
      ids={ids}
      onNavigate={(id) => {
        setStep((current) => (current.type === 'form' ? { ...current, id } : current));
        onNavigate?.(id);
      }}
      onModeChange={(mode) => setStep((current) => (current.type === 'form' ? { ...current, mode } : current))}
      onAdd={() => setStep({ type: 'period' })}
      onClose={onClose}
    />
  );
}
