import { useEffect, useState } from 'react';
import type { ItemRow } from '@foodland/shared';
import { ItemFormModal } from '../components/ItemFormModal';

/**
 * "+" trong bảng chọn mã hàng: thêm nhanh vật tư rồi điền vào đúng dòng.
 * `itemModal` phải đặt ngoài Form của chứng từ.
 */
export function useQuickAddItem(items: ItemRow[] | undefined, onAdded: (lineId: string, code: string) => void) {
  const [addingFor, setAddingFor] = useState<string | null>(null);
  const [added, setAdded] = useState<{ lineId: string; code: string } | null>(null);

  // Điền khi danh mục đã nạp lại xong và có mã vừa lưu.
  useEffect(() => {
    if (!added || !items?.some((i) => i.code === added.code)) return;
    setAdded(null);
    onAdded(added.lineId, added.code);
    // Chỉ chạy khi có vật tư mới hoặc danh mục đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [added, items]);

  const itemModal = addingFor && (
    <ItemFormModal
      mode="create"
      onClose={() => setAddingFor(null)}
      onSaved={(code) => setAdded({ lineId: addingFor, code })}
    />
  );
  return { addItem: setAddingFor, itemModal };
}
