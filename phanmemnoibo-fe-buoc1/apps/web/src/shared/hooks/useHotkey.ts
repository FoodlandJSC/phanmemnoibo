import { useEffect, useRef } from 'react';

/**
 * Đăng ký phím tắt toàn trang, ví dụ useHotkey('f9', openCreate) hoặc useHotkey('ctrl+q', focusSearch).
 * Giữ phím tắt kiểu MISA: F9 = Thêm nhanh, Ctrl+Q = Tìm tính năng.
 */
export function useHotkey(combo: string, handler: (event: KeyboardEvent) => void, enabled = true) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return;
    const parts = combo.toLowerCase().split('+');
    const key = parts[parts.length - 1];
    const wantCtrl = parts.includes('ctrl');
    const wantShift = parts.includes('shift');
    const wantAlt = parts.includes('alt');

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== key) return;
      if ((event.ctrlKey || event.metaKey) !== wantCtrl) return;
      if (event.shiftKey !== wantShift) return;
      if (event.altKey !== wantAlt) return;
      event.preventDefault();
      handlerRef.current(event);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [combo, enabled]);
}
