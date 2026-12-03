import type { ICellRendererParams } from 'ag-grid-community';
import type { PurchaseOrderLine } from '@foodland/shared';

export type RemoveLineCellProps = ICellRendererParams<PurchaseOrderLine> & {
  onRemove: (id: string) => void;
};

/** Nút xóa một dòng hàng trong lưới của form. */
export function RemoveLineCell({ data, node, onRemove }: RemoveLineCellProps) {
  if (!data || node.rowPinned) return null;
  return (
    <button type="button" className="po-remove-line" title="Xóa dòng" onClick={() => onRemove(data.id)}>
      ✕
    </button>
  );
}
