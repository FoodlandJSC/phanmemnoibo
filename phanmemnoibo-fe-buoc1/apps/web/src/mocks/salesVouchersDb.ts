import {
  computeSalesLine,
  isSalesIssued,
  mergeSalesLines,
  salesNumberOf,
  splitSalesLine,
  uid,
  type AllocatedLine,
  type AvailableLot,
  type LotAllocation,
  type SalesVoucher,
  type SalesVoucherInput,
  type SalesVoucherListParams,
  type SalesVoucherLine,
  type WaitingData,
  type WaitingLine,
  type StockLot,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { clone, delay } from './delay';
import { deliveryStore } from './deliveryStore';
import { inventoryDb } from './inventoryDb';
import { lotCost, NO_COST } from './purchaseCost';
import { itemsDb } from './itemsDb';
import { nextNumber } from './numbering';
import { cashNumbersOf } from './cashStore';
import { quotationStore, quoteSavedAt } from './quotationStore';
import { salesLinesReturned } from './salesReturnStore';
import { nextSeq } from './sequence';
import { purchaseReturnStore } from './purchaseReturnStore';
import { salesStore } from './salesStore';

/**
 * Mô phỏng backend của chứng từ bán: "Kiêm phiếu xuất kho" sinh dòng xuất trừ đúng lô đã chọn
 * (`stock_issue_allocation`), và ghi giá bán vào báo giá của khách (`customer_price`).
 */
const customerPrices = new Map<string, { price: number; at: number }>();
const priceKey = (customerId: string, itemId: string) => `${customerId}|${itemId}`;

/** Dòng nào được phân bổ sau khi chờ hàng, để "Bỏ phân bổ" không đụng dòng chọn phiếu lúc bán. */
const allocatedLots = new Map<string, string>();
/** Phần bị tách → dòng gốc, để gộp lại khi bỏ phân bổ. */
const rootOf = new Map<string, string>();
const isAllocated = (line: SalesVoucherLine) => line.lotId !== null && allocatedLots.get(line.id) === line.lotId;

/** Ngày hoàn thành đơn: hôm nay, nhưng không trước ngày của phiếu nhập đã lấy. */
function completionDate(lines: SalesVoucherLine[]): string {
  const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
  return lines.reduce((date, line) => {
    const received = lots.get(line.lotId ?? '')?.receiptDate;
    return received && received > date ? received : date;
  }, dayjs().format(ISO_DATE));
}

/** Phiếu xuất lấy ngày đơn được xuất đủ (người dùng chốt 04/12/2026). */
function dated<T extends SalesVoucherInput>(voucher: T): T {
  const date = completionDate(voucher.lines);
  return { ...voucher, issueDate: date, issuePostingDate: date };
}

function find(id: string): SalesVoucher {
  const found = salesStore.vouchers.find((v) => v.id === id);
  if (!found) throw new Error('Không tìm thấy chứng từ bán hàng.');
  return found;
}

/** Phiếu xuất đã có trong sổ kho (kể cả dữ liệu mẫu) và trên các chứng từ bán khác. */
const usedIssueNos = (exceptId?: string) => [
  ...inventoryDb
    .issues()
    .filter((x) => !(exceptId && x.id.startsWith(`iss-sv-${exceptId}-`)))
    .map((x) => x.docNo),
  ...salesStore.vouchers.filter((v) => v.id !== exceptId).map((v) => v.issueNo),
];

/** Dịch vụ không có tồn kho. */
async function stockItemIds(): Promise<Set<string>> {
  const items = await itemsDb.list();
  return new Set(items.filter((i) => i.type !== 'service').map((i) => i.id));
}

function assertNoReturn(voucher: SalesVoucher) {
  if (salesLinesReturned(voucher.lines.map((l) => l.id))) {
    throw new Error('Chứng từ này đã có hàng bán bị trả lại, không sửa hoặc xóa được.');
  }
}

/** Chứng từ đã giao xong thì khóa sửa, xóa; muốn sửa phải "Hủy xác nhận" ở Giao nhận trước. */
function assertNotDelivered(voucher: SalesVoucher) {
  if (deliveryStore.records.get(voucher.id)?.deliveredAt) {
    throw new Error('Chứng từ này đã giao xong, không sửa hoặc xóa được. Vào Giao nhận → Đơn đi, chọn "Hủy xác nhận" nếu cần sửa.');
  }
}

async function assertValid(input: SalesVoucherInput, exceptId?: string) {
  const number = salesNumberOf(input).toLowerCase();
  if (salesStore.vouchers.some((v) => v.id !== exceptId && salesNumberOf(v).toLowerCase() === number)) {
    throw new Error(`Số chứng từ "${salesNumberOf(input)}" đã tồn tại.`);
  }
  // SQL v9: ngày hạch toán không trước ngày chứng từ.
  if (input.postingDate < input.voucherDate) throw new Error('Ngày hạch toán không được trước ngày chứng từ.');
  if (!input.isIssueStock) return;

  if (!input.issueNo) throw new Error('Nhập số phiếu xuất.');
  if (usedIssueNos(exceptId).some((n) => n.toLowerCase() === input.issueNo.toLowerCase())) {
    throw new Error(`Số phiếu xuất "${input.issueNo}" đã tồn tại.`);
  }
  if (input.issuePostingDate < input.issueDate) {
    throw new Error('Phiếu xuất: ngày hạch toán không được trước ngày chứng từ.');
  }

  const stockIds = await stockItemIds();
  const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
  const previous = salesStore.vouchers.find((v) => v.id === exceptId);
  // [GIẢ ĐỊNH] Dòng từng "Chờ hàng về" được lấy phiếu nhập có ngày sau ngày xuất; phiếu xuất giữ ngày cũ.
  const mayBeLater = (line: SalesVoucherLine) =>
    previous?.lines.some((l) => l.itemId === line.itemId && (l.waiting || l.lotId === line.lotId)) ?? false;
  const taken = new Map<string, number>();
  for (const line of input.lines) {
    if (!stockIds.has(line.itemId)) continue;
    const name = `${line.itemCode}`;
    if (!line.warehouseCode) throw new Error(`${name}: chọn kho xuất.`);
    if (line.waiting) continue;
    const lot = line.lotId ? lots.get(line.lotId) : undefined;
    if (!lot) throw new Error(`${name}: chọn phiếu nhập để xuất, hoặc tích "Chờ hàng về".`);
    if (lot.itemId !== line.itemId || lot.warehouseCode !== line.warehouseCode) {
      throw new Error(`${name}: phiếu nhập đã chọn không có mặt hàng này ở kho này, hãy chọn lại.`);
    }
    if (lot.receiptDate > input.issuePostingDate && !mayBeLater(line)) {
      throw new Error(`${name}: phiếu nhập ${lot.receiptNo} có ngày sau ngày xuất.`);
    }
    // Nhiều dòng cùng lô thì cộng dồn.
    const total = (taken.get(lot.id) ?? 0) + line.quantity;
    taken.set(lot.id, total);
    const available = inventoryDb.remainingOf(lot, exceptId);
    if (total > available) {
      throw new Error(
        `${name}: phiếu nhập ${lot.receiptNo} chỉ còn ${available}. Thêm dòng chọn phiếu nhập khác, hoặc tích "Chờ hàng về" cho phần thiếu.`,
      );
    }
  }
}

async function issue(voucher: SalesVoucher) {
  const stockIds = await stockItemIds();
  inventoryDb.setIssues(
    voucher.id,
    !voucher.isIssueStock
      ? []
      : voucher.lines
          .filter((l) => stockIds.has(l.itemId))
          .map((line) => ({
            itemId: line.itemId,
            docNo: voucher.issueNo,
            date: voucher.issuePostingDate,
            warehouseCode: line.warehouseCode,
            lotId: line.waiting ? null : line.lotId,
            customerId: voucher.customerId,
            quantity: line.quantity,
            salePrice: line.unitPrice,
            salesOrderLineId: line.salesOrderLineId,
          })),
  );
}

/** Giá bán vừa báo cho khách; chỉ ghi khi lưu chứng từ, phân bổ hàng chờ không đổi giá. */
function rememberPrices(voucher: SalesVoucher) {
  for (const line of voucher.lines) {
    if (!line.isPromotion && line.unitPrice > 0) {
      customerPrices.set(priceKey(voucher.customerId, line.itemId), { price: line.unitPrice, at: nextSeq() });
    }
  }
}

/** Không xuất kho thì dòng không giữ lô, giá vốn. */
function normalize(input: SalesVoucherInput, line: SalesVoucherLine): SalesVoucherLine {
  const noLot = !input.isIssueStock || line.waiting;
  return computeSalesLine(
    noLot ? { ...line, lotId: null, receiptNo: '', unitCost: 0, lotNo: '', expiryDate: null } : line,
  );
}

async function save(id: string, input: SalesVoucherInput): Promise<SalesVoucher> {
  const voucher: SalesVoucher = { ...input, id, lines: input.lines.map((line) => normalize(input, line)) };
  salesStore.vouchers = [voucher, ...salesStore.vouchers.filter((v) => v.id !== id)];
  await issue(voucher);
  rememberPrices(voucher);
  return clone(voucher);
}

/** Lô của sổ kho theo dạng hiển thị ở hộp chọn phiếu nhập. */
function toAvailable(lot: StockLot, unit: string, exceptVoucherId?: string): AvailableLot {
  const remaining = inventoryDb.remainingOf(lot, exceptVoucherId);
  return {
    id: lot.id,
    receiptNo: lot.receiptNo,
    receiptDate: lot.receiptDate,
    warehouseCode: lot.warehouseCode,
    unit,
    receivedQuantity: lot.quantity,
    remaining,
    unitCost: lot.unitCost,
    ...(lotCost(lot) ?? NO_COST),
    value: remaining * lot.unitCost,
    lotNo: lot.lotNo ?? '',
    expiryDate: lot.expiryDate,
  };
}

/** Hạn dùng gần nhất lên đầu. */
const byExpiry = (a: AvailableLot, b: AvailableLot) =>
  (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') || a.receiptDate.localeCompare(b.receiptDate);

const round = (value: number) => Math.round(value * 10000) / 10000;

/** Dòng đang chờ hàng, đơn cũ trước. [GIẢ ĐỊNH] Ưu tiên theo ngày rồi số chứng từ bán. */
function waitingOf(stockIds: Set<string>): WaitingLine[] {
  return salesStore.vouchers
    .filter((v) => v.isIssueStock)
    .flatMap((v) =>
      v.lines
        .filter((l) => l.waiting && stockIds.has(l.itemId))
        .map((l) => ({
          id: l.id,
          voucherId: v.id,
          voucherNo: salesNumberOf(v),
          issueNo: v.issueNo,
          orderDate: v.voucherDate,
          customerName: v.customerName,
          salesPersonId: v.salesPersonId,
          itemId: l.itemId,
          itemCode: l.itemCode,
          itemName: l.itemName,
          unit: l.unit,
          warehouseCode: l.warehouseCode,
          quantity: l.quantity,
        })),
    )
    .sort((a, b) => a.orderDate.localeCompare(b.orderDate) || a.voucherNo.localeCompare(b.voucherNo));
}

export const salesVouchersDb = {
  async list(params: SalesVoucherListParams): Promise<SalesVoucher[]> {
    await delay();
    return clone(
      salesStore.vouchers
        .filter((v) => v.postingDate >= params.from && v.postingDate <= params.to)
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || salesNumberOf(b).localeCompare(salesNumberOf(a))),
    );
  },

  async get(id: string): Promise<SalesVoucher> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: SalesVoucherInput): Promise<SalesVoucher> {
    await delay();
    await assertValid(input);
    return save(`sv-${uid()}`, input);
  },

  async update(id: string, input: SalesVoucherInput): Promise<SalesVoucher> {
    await delay();
    const previous = find(id);
    assertNoReturn(previous);
    assertNotDelivered(previous);
    // Sửa tay cho đủ hàng cũng là hoàn thành đơn; ngày người dùng tự đổi thì giữ.
    const completes =
      !isSalesIssued(previous) &&
      isSalesIssued(input) &&
      input.issueDate === previous.issueDate &&
      input.issuePostingDate === previous.issuePostingDate;
    const next = completes ? dated(input) : input;
    await assertValid(next, id);
    return save(id, next);
  },

  async remove(id: string): Promise<void> {
    await delay();
    const voucher = find(id);
    assertNoReturn(voucher);
    assertNotDelivered(voucher);
    deliveryStore.records.delete(id);
    inventoryDb.setIssues(id, []);
    salesStore.vouchers = salesStore.vouchers.filter((v) => v.id !== id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh: chứng từ B + 6 số, phiếu thu PT + 5, báo có BC + 5, phiếu xuất XK + 6. */
  async nextNumbers(): Promise<{ voucherNo: string; cashNo: string; bankNo: string; issueNo: string }> {
    await delay(60);
    const vouchers = salesStore.vouchers;
    // Phiếu thu của trả lại hàng mua dùng chung dãy PT.
    const cash = [...vouchers.map((v) => v.cashNo), ...purchaseReturnStore.returns.map((r) => r.cashNo), ...cashNumbersOf('PT')];
    return {
      voucherNo: nextNumber('B', 6, 63000, vouchers.map((v) => v.voucherNo)),
      cashNo: nextNumber('PT', 5, 3500, cash),
      bankNo: nextNumber('BC', 5, 1200, cash),
      issueNo: nextNumber('XK', 6, 65500, usedIssueNos()),
    };
  },

  /**
   * Chứng từ bán chưa có phiếu xuất (có hàng cần xuất), cho ô "Nhập CT bán hàng" của phiếu xuất kho loại Bán hàng.
   * Chứng từ đã giao xong hoặc đã có hàng trả lại thì không còn lập phiếu xuất được.
   */
  async pendingIssue(): Promise<SalesVoucher[]> {
    await delay(60);
    const stockIds = await stockItemIds();
    return clone(
      salesStore.vouchers
        .filter(
          (v) =>
            !v.isIssueStock &&
            v.lines.some((l) => stockIds.has(l.itemId)) &&
            !deliveryStore.records.get(v.id)?.deliveredAt &&
            !salesLinesReturned(v.lines.map((l) => l.id)),
        )
        .sort((a, b) => b.postingDate.localeCompare(a.postingDate) || salesNumberOf(b).localeCompare(salesNumberOf(a))),
    );
  },

  /** Lô còn tồn của một mặt hàng, hạn dùng gần nhất lên đầu. */
  async availableLots(itemId: string, exceptVoucherId?: string): Promise<AvailableLot[]> {
    await delay(60);
    const unit = (await itemsDb.list()).find((i) => i.id === itemId)?.unit ?? '';
    return inventoryDb
      .lots()
      .filter((l) => l.itemId === itemId)
      .map((lot) => toAvailable(lot, unit, exceptVoucherId))
      .filter((lot) => lot.remaining > 0)
      .sort(byExpiry);
  },

  /** Các dòng đang chờ hàng và phiếu nhập còn tồn đúng mặt hàng, đúng kho. */
  async waiting(): Promise<WaitingData> {
    await delay(60);
    const lines = waitingOf(await stockItemIds());
    const units = new Map(lines.map((l) => [`${l.itemId}|${l.warehouseCode}`, l.unit]));
    const lots = inventoryDb
      .lots()
      .flatMap((lot) => {
        const unit = units.get(`${lot.itemId}|${lot.warehouseCode}`);
        return unit === undefined ? [] : [{ ...toAvailable(lot, unit), itemId: lot.itemId }];
      })
      .filter((lot) => lot.remaining > 0)
      .sort(byExpiry);
    return clone({ lines, lots });
  },

  /**
   * Gán phiếu nhập cho các dòng chờ hàng (`stock_issue_allocation`). Giá bán, tiền hàng không đổi.
   * Mỗi dòng ở đây chỉ giữ một phiếu nhập nên được tách; phần chưa đủ vẫn "Chờ hàng về".
   */
  async allocate(allocations: LotAllocation[]): Promise<void> {
    await delay();
    const lots = new Map(inventoryDb.lots().map((l) => [l.id, l]));
    const perLot = new Map<string, number>();
    const perLine = new Map<string, LotAllocation[]>();
    // Kiểm tra hết rồi mới ghi, để không phân bổ dở dang.
    for (const allocation of allocations.filter((a) => a.quantity > 0)) {
      const line = find(allocation.voucherId).lines.find((l) => l.id === allocation.lineId);
      if (!line?.waiting) throw new Error('Có dòng không còn chờ hàng, hãy nạp lại.');
      const lot = lots.get(allocation.lotId);
      if (!lot || lot.itemId !== line.itemId || lot.warehouseCode !== line.warehouseCode) {
        throw new Error(`${line.itemCode}: phiếu nhập không có mặt hàng này ở kho này.`);
      }
      const fromLot = round((perLot.get(lot.id) ?? 0) + allocation.quantity);
      if (fromLot > inventoryDb.remainingOf(lot)) {
        throw new Error(`${line.itemCode}: phiếu nhập ${lot.receiptNo} không còn đủ, hãy nạp lại.`);
      }
      perLot.set(lot.id, fromLot);
      const list = [...(perLine.get(line.id) ?? []), allocation];
      if (round(list.reduce((sum, a) => sum + a.quantity, 0)) > line.quantity) {
        throw new Error(`${line.itemCode}: phân bổ vượt số đang chờ.`);
      }
      perLine.set(line.id, list);
    }

    for (const voucherId of new Set(allocations.map((a) => a.voucherId))) {
      const voucher = find(voucherId);
      const lines = voucher.lines.flatMap((line) => {
        const list = perLine.get(line.id);
        if (!list) return [line];
        const parts = list.map((allocation, index): SalesVoucherLine => {
          const lot = lots.get(allocation.lotId)!;
          return {
            ...line,
            id: index === 0 ? line.id : uid(),
            quantity: allocation.quantity,
            waiting: false,
            lotId: lot.id,
            receiptNo: lot.receiptNo,
            unitCost: lot.unitCost,
            lotNo: lot.lotNo ?? '',
            expiryDate: lot.expiryDate,
          };
        });
        const root = rootOf.get(line.id) ?? line.id;
        for (const part of parts) {
          allocatedLots.set(part.id, part.lotId!);
          rootOf.set(part.id, root);
        }
        const left = round(line.quantity - list.reduce((sum, a) => sum + a.quantity, 0));
        if (left > 0) {
          const rest = { ...line, id: uid(), quantity: left };
          rootOf.set(rest.id, root);
          parts.push(rest);
        }
        return splitSalesLine(line, parts);
      });
      const allocated: SalesVoucher = { ...voucher, lines };
      const updated = isSalesIssued(allocated) ? dated(allocated) : allocated;
      salesStore.vouchers = salesStore.vouchers.map((v) => (v.id === voucherId ? updated : v));
      await issue(updated);
    }
  },

  /** Các dòng đã được phân bổ từ một phiếu nhập. */
  async allocatedFrom(receiptNo: string): Promise<AllocatedLine[]> {
    await delay(40);
    return salesStore.vouchers.flatMap((v) =>
      v.lines
        .filter((l) => isAllocated(l) && l.receiptNo === receiptNo)
        .map((l) => ({
          voucherId: v.id,
          voucherNo: salesNumberOf(v),
          issueNo: v.issueNo,
          customerName: v.customerName,
          itemCode: l.itemCode,
          unit: l.unit,
          quantity: l.quantity,
        })),
    );
  },

  /** "Bỏ phân bổ": trả các dòng đã phân bổ từ phiếu nhập này về "Chờ hàng về". */
  async unallocate(receiptNo: string): Promise<void> {
    await delay();
    const undo = (l: SalesVoucherLine) => isAllocated(l) && l.receiptNo === receiptNo;
    for (const voucher of salesStore.vouchers.filter((v) => v.lines.some(undo))) {
      const lines: SalesVoucherLine[] = [];
      for (const line of voucher.lines) {
        const next = undo(line)
          ? { ...line, waiting: true, lotId: null, receiptNo: '', unitCost: 0, costAmount: 0, lotNo: '', expiryDate: null }
          : line;
        if (undo(line)) allocatedLots.delete(line.id);
        // Gộp với phần còn chờ của cùng dòng gốc.
        const root = rootOf.get(next.id);
        const index = lines.findIndex(
          (l) =>
            next.waiting && l.waiting && root !== undefined && rootOf.get(l.id) === root &&
            l.unitPrice === next.unitPrice && l.discountRate === next.discountRate && l.vatRate === next.vatRate,
        );
        if (index < 0) lines.push(next);
        else lines[index] = mergeSalesLines(lines[index]!, next);
      }
      // Chưa đủ hàng thì phiếu xuất trở về ngày của chứng từ bán.
      const updated = { ...voucher, lines, issueDate: voucher.voucherDate, issuePostingDate: voucher.postingDate };
      salesStore.vouchers = salesStore.vouchers.map((v) => (v.id === voucher.id ? updated : v));
      await issue(updated);
    }
  },

  /**
   * Giá điền sẵn cho khách: giá đã bán hoặc đã báo gần nhất, cái nào ghi sau thì lấy cái đó
   * (người dùng chốt 07/12/2026). Báo giá bị xóa thì giá của nó không còn; hết hạn không tự bỏ.
   */
  async customerPrices(customerId: string): Promise<Record<string, number>> {
    await delay(40);
    const best = new Map<string, { price: number; at: number }>();
    const offer = (itemId: string, price: number, at: number) => {
      const current = best.get(itemId);
      if (!current || at >= current.at) best.set(itemId, { price, at });
    };
    for (const [key, entry] of customerPrices) {
      const [customer, itemId] = key.split('|');
      if (customer === customerId && itemId) offer(itemId, entry.price, entry.at);
    }
    for (const quote of quotationStore.quotes) {
      if (quote.customerId !== customerId) continue;
      const at = quoteSavedAt.get(quote.id) ?? 0;
      for (const line of quote.lines) {
        if (!line.isPromotion && line.unitPrice > 0) offer(line.itemId, line.unitPrice, at);
      }
    }
    return Object.fromEntries([...best].map(([itemId, entry]) => [itemId, entry.price]));
  },
};
