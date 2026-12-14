import { useNavigate } from 'react-router-dom';
import type { DebtKind } from '@foodland/shared';
import { DebtPage } from '@/features/accounting/debts';
import { MultiOffsetModal } from '../components/MultiOffsetModal';
import { CollectionDriveModal } from '../components/CollectionDriveModal';
import { NettingModal } from '../components/NettingModal';
import { OffsetModal } from '../components/OffsetModal';
import { UnoffsetModal } from '../components/UnoffsetModal';

export type OffsetMode = 'offset' | 'multi' | 'unoffset' | 'netting' | 'drive';

/**
 * Các mục Đối trừ chứng từ, Đối trừ nhiều đối tượng, Bỏ đối trừ, Bù trừ công nợ của Bán hàng, Mua hàng: như MISA,
 * mở hộp thoại trên màn Công nợ; đóng hộp thì về lại Công nợ.
 */
export function OffsetScreen({ kind, mode }: { kind: DebtKind; mode: OffsetMode }) {
  const navigate = useNavigate();
  const close = () => navigate(kind === 'receivable' ? '/ban-hang/cong-no' : '/mua-hang/cong-no');
  return (
    <>
      <DebtPage kind={kind} />
      {mode === 'offset' && <OffsetModal kind={kind} onClose={close} />}
      {mode === 'multi' && <MultiOffsetModal kind={kind} onClose={close} />}
      {mode === 'unoffset' && <UnoffsetModal kind={kind} onClose={close} />}
      {mode === 'netting' && <NettingModal onClose={close} />}
      {mode === 'drive' && <CollectionDriveModal onClose={close} />}
    </>
  );
}
