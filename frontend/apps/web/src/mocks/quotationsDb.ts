import {
  computeQuotationLine,
  uid,
  type Quotation,
  type QuotationInput,
  type QuotationListParams,
} from '@foodland/shared';
import { clone, delay } from './delay';
import { nextNumber } from './numbering';
import { quotationStore, quoteSavedAt } from './quotationStore';
import { nextSeq } from './sequence';

/** Mô phỏng backend của Báo giá. Báo giá không ghi sổ và không đổi tồn kho. */
function find(id: string): Quotation {
  const found = quotationStore.quotes.find((q) => q.id === id);
  if (!found) throw new Error('Không tìm thấy báo giá.');
  return found;
}

function assertValid(input: QuotationInput, exceptId?: string) {
  const number = input.quoteNo.toLowerCase();
  if (quotationStore.quotes.some((q) => q.id !== exceptId && q.quoteNo.toLowerCase() === number)) {
    throw new Error(`Số báo giá "${input.quoteNo}" đã tồn tại.`);
  }
  // SQL v9: hiệu lực đến không trước ngày báo giá.
  if (input.validUntil && input.validUntil < input.quoteDate) {
    throw new Error('Hiệu lực đến không được trước ngày báo giá.');
  }
}

function save(id: string, input: QuotationInput): Quotation {
  const quote: Quotation = { ...input, id, lines: input.lines.map(computeQuotationLine) };
  quotationStore.quotes = [quote, ...quotationStore.quotes.filter((q) => q.id !== id)];
  quoteSavedAt.set(id, nextSeq());
  return clone(quote);
}

export const quotationsDb = {
  async list(params: QuotationListParams): Promise<Quotation[]> {
    await delay();
    return clone(
      quotationStore.quotes
        .filter((q) => q.quoteDate >= params.from && q.quoteDate <= params.to)
        .sort((a, b) => b.quoteDate.localeCompare(a.quoteDate) || b.quoteNo.localeCompare(a.quoteNo)),
    );
  },

  async get(id: string): Promise<Quotation> {
    await delay(60);
    return clone(find(id));
  },

  async create(input: QuotationInput): Promise<Quotation> {
    await delay();
    assertValid(input);
    return save(`qt-${uid()}`, input);
  },

  async update(id: string, input: QuotationInput): Promise<Quotation> {
    await delay();
    find(id);
    assertValid(input, id);
    return save(id, input);
  },

  async remove(id: string): Promise<void> {
    await delay();
    find(id);
    quotationStore.quotes = quotationStore.quotes.filter((q) => q.id !== id);
    quoteSavedAt.delete(id);
  },

  /** [GIẢ ĐỊNH] Số tự sinh: BG + 4 chữ số; sửa tay được. */
  async nextNo(): Promise<string> {
    await delay(60);
    return nextNumber('BG', 4, 3000, quotationStore.quotes.map((q) => q.quoteNo));
  },
};
