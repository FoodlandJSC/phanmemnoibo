import { createContext, useContext } from 'react';
import type { DocLink } from '@foodland/shared';

/** Mở một chứng từ liên quan ngay trên trang đang đứng; phần dựng form nằm ở `app/` (shared không import feature). */
export type OpenLinkedDoc = (link: DocLink) => void;

export const DocOpenerContext = createContext<OpenLinkedDoc>(() => undefined);

export const useOpenLinkedDoc = () => useContext(DocOpenerContext);
