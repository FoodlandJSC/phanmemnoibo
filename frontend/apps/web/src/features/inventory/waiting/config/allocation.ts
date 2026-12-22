import {
  allocateLots,
  type ID,
  type LotAllocation,
  type WaitingLine,
  type WaitingLot,
} from '@foodland/shared';

export interface PlannedLine {
  line: WaitingLine;
  quantity: number;
  /** Lấy từ những phiếu nhập nào. */
  picks: { lot: WaitingLot; quantity: number }[];
}

const round = (value: number) => Math.round(value * 10000) / 10000;

/**
 * Chia hàng của các phiếu nhập cho các dòng chờ. Đủ cho mọi dòng thì điền sẵn; thiếu thì để người
 * dùng tự nhập từng đơn, không tự ưu tiên đơn nào `[XÁC NHẬN]` 04/12/2026.
 */
export function planGroup(lines: WaitingLine[], lots: WaitingLot[], typed: Record<ID, number>) {
  const available = round(lots.reduce((sum, lot) => sum + lot.remaining, 0));
  const typedTotal = round(lines.reduce((sum, l) => sum + (typed[l.id] ?? 0), 0));
  const short = round(lines.reduce((sum, l) => sum + l.quantity, 0)) > available;
  const remaining = lots.map((lot) => ({ ...lot }));

  const planned: PlannedLine[] = lines.map((line) => {
    const quantity = typed[line.id] ?? (short ? 0 : line.quantity);
    const { picks } = allocateLots(quantity, remaining);
    for (const pick of picks) {
      const lot = remaining.find((l) => l.id === pick.lot.id)!;
      lot.remaining = round(lot.remaining - pick.quantity);
    }
    return {
      line,
      quantity,
      picks: picks.map((p) => ({ lot: p.lot as WaitingLot, quantity: p.quantity })),
    };
  });

  const allocated = round(planned.reduce((sum, p) => sum + p.quantity, 0));
  return { planned, available, allocated, short, over: typedTotal > available };
}

export const toAllocations = (planned: PlannedLine[]): LotAllocation[] =>
  planned.flatMap(({ line, picks }) =>
    picks.map(({ lot, quantity }) => ({
      voucherId: line.voucherId,
      lineId: line.id,
      lotId: lot.id,
      quantity,
    })),
  );

export const groupKey = (x: { itemId: ID; warehouseCode: string }) =>
  `${x.itemId}|${x.warehouseCode}`;
