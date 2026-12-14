import type { SuppressKeyboardEventParams } from 'ag-grid-community';
import type { ItemRow } from '@foodland/shared';
import { ItemLookupEditor } from '../components/ItemLookupEditor';

/** Thuộc tính cột "Mã hàng" của lưới chứng từ: mở bảng chọn có số lượng tồn. `showPrices` chỉ dùng cho chứng từ bán. */
export function itemLookup(items: ItemRow[], onAddItem?: (lineId: string) => void, { showPrices = false } = {}) {
  return {
    cellEditor: ItemLookupEditor,
    cellEditorPopup: true,
    cellEditorPopupPosition: 'under' as const,
    cellEditorParams: { items, onAddItem, showPrices },
    // Phím điều khiển do bảng chọn xử lý.
    suppressKeyboardEvent: (p: SuppressKeyboardEventParams) =>
      p.editing && ['Enter', 'ArrowUp', 'ArrowDown'].includes(p.event.key),
  };
}
