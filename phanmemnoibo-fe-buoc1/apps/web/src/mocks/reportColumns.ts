/** Cách khai báo cột và vài phép gom số, dùng chung cho mọi báo cáo. */
import type { ReportColumn } from '@foodland/shared';

export const col = (key: string, title: string, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, ...extra });
export const money = (key: string, title: string, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, type: 'number', sum: true, width: 130, ...extra });
export const qty = (key: string, title: string, extra: Partial<ReportColumn> = {}): ReportColumn => ({ key, title, type: 'quantity', sum: true, width: 90, ...extra });
export const date = (key: string, title: string): ReportColumn => ({ key, title, type: 'date', width: 105 });

/** Cột MISA có mà phần mềm chưa có nguồn số: giữ cột, để trống cả dòng tổng `[XÁC NHẬN]` 10/12/2026. */
export const blank = (key: string, title: string, width: number): ReportColumn => ({ key, title, width, type: 'number' });
/** 5 mã quy cách như MISA. Dòng chứng từ mới lưu một mã (`specCode`) nên cột 2–5 để trống. */
export const SPEC_COLUMNS: ReportColumn[] = [1, 2, 3, 4, 5].map((n) => col(n === 1 ? 'specCode' : `specCode${n}`, `Mã quy cách ${n}`, { width: 70 }));

export const sum = <T>(list: T[], of: (item: T) => number) => list.reduce((total, item) => total + of(item), 0);
export function groupBy<T, K>(list: T[], keyOf: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of list) {
    const key = keyOf(item);
    const group = map.get(key);
    if (group) group.push(item);
    else map.set(key, [item]);
  }
  return map;
}
