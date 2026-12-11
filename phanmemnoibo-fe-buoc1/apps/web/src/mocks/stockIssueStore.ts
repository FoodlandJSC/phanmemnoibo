import type { StockIssueDoc, StockTransfer } from '@foodland/shared';

/** Dữ liệu giả trong bộ nhớ: phiếu xuất khác và phiếu chuyển kho lập trực tiếp ở Kho. */
export const stockIssueStore: { docs: StockIssueDoc[]; transfers: StockTransfer[] } = { docs: [], transfers: [] };

export const issueDocsUseObject = (id: string) =>
  stockIssueStore.docs.some((d) => d.objectId === id) || stockIssueStore.transfers.some((t) => t.transporterId === id);

export const issueDocsUseItem = (itemCode: string) =>
  stockIssueStore.docs.some((d) => d.lines.some((l) => l.itemCode === itemCode)) ||
  stockIssueStore.transfers.some((t) => t.lines.some((l) => l.itemCode === itemCode));

export function renameIssueItem(oldCode: string, newCode: string): void {
  stockIssueStore.docs = stockIssueStore.docs.map((d) => ({
    ...d,
    lines: d.lines.map((l) => (l.itemCode === oldCode ? { ...l, itemCode: newCode } : l)),
  }));
  stockIssueStore.transfers = stockIssueStore.transfers.map((t) => ({
    ...t,
    lines: t.lines.map((l) => (l.itemCode === oldCode ? { ...l, itemCode: newCode } : l)),
  }));
}
