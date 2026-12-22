import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { CashCountFlow } from '@/features/cash/cash-counts';
import {
  BulkIncreaseModal,
  CostAllocationFlow,
  OpeningToolsModal,
  ToolDecreaseFormModal,
  ToolFormModal,
  ToolStocktakeFlow,
} from '@/features/ccdc/tools';
import { CashActionDialog, type CashDialogKey } from '@/features/cash/cash-vouchers';
import type { CashMethod } from '@foodland/shared';
import type { ActionDialogKey } from '../nav';

type OpenDialog = (dialog: ActionDialogKey, method?: CashMethod) => void;
const ActionDialogContext = createContext<OpenDialog>(() => undefined);

/** Mở hộp thoại của menu trái ngay trên trang đang đứng, không điều hướng. */
export const useOpenActionDialog = () => useContext(ActionDialogContext);

export function ActionDialogProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<ActionDialogKey | null>(null);
  const [method, setMethod] = useState<CashMethod>('cash');
  const open = useMemo<OpenDialog>(
    () =>
      (key, next = 'cash') => {
        setMethod(next);
        setDialog(key);
      },
    [],
  );
  return (
    <ActionDialogContext.Provider value={open}>
      {children}
      <CashActionDialog
        dialog={
          dialog === null || dialog === 'cash-count' || dialog.startsWith('tool-')
            ? null
            : (dialog as CashDialogKey)
        }
        method={method}
        onClose={() => setDialog(null)}
      />
      {dialog === 'tool-increase' && <ToolFormModal id={null} onClose={() => setDialog(null)} />}
      {dialog === 'tool-increase-bulk' && <BulkIncreaseModal onClose={() => setDialog(null)} />}
      {dialog === 'tool-decrease' && (
        <ToolDecreaseFormModal initial={{ mode: 'create' }} onClose={() => setDialog(null)} />
      )}
      {dialog === 'tool-stocktake' && (
        <ToolStocktakeFlow initial={{ mode: 'new' }} onClose={() => setDialog(null)} />
      )}
      {dialog === 'tool-opening' && <OpeningToolsModal onClose={() => setDialog(null)} />}
      {dialog === 'tool-allocation' && (
        <CostAllocationFlow initial={{ mode: 'new' }} onClose={() => setDialog(null)} />
      )}
      {dialog === 'cash-count' && (
        <CashCountFlow initial={{ mode: 'new' }} onClose={() => setDialog(null)} />
      )}
    </ActionDialogContext.Provider>
  );
}
