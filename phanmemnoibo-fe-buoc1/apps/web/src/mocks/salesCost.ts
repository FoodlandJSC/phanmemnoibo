import type { SalesVoucherLine } from '@foodland/shared';

/**
 * Giá nhập (gồm thuế, phí vận chuyển, đã trừ chiết khấu) của một dòng bán: biết được khi đã xuất đúng lô.
 * Dịch vụ không qua kho nên bằng 0; chưa xuất hoặc "Chờ hàng về" thì chưa biết (null).
 */
export const salesLineCost = (line: SalesVoucherLine, isService: boolean): number | null =>
  isService ? 0 : line.lotId && !line.waiting ? line.costAmount : null;
