import {
  PAYMENT_TERMS,
  type CashFlowItem,
  type Currency,
  type InvoiceTemplate,
  type PaymentForm,
  type PaymentTerm,
  type StatCode,
  type TaxRate,
} from '@foodland/shared';
import { assertParent, assertUniqueCode, createCatalogDb, hasChildren } from './catalogFactory';
import { cashStore } from './cashStore';
import { cashFlowItemsSeed, currenciesSeed, invoiceTemplatesSeed, paymentFormsSeed, resourceTaxSeed, specialTaxSeed, statCodesSeed } from './otherCatalogsSeed';
import { purchaseStore } from './purchaseStore';

export const invoiceTemplatesDb = createCatalogDb<InvoiceTemplate>('iv', invoiceTemplatesSeed, {
  check: (input, others) => {
    assertUniqueCode(input.code, others, 'Mẫu số');
    if (!input.name.trim()) throw new Error('Nhập tên mẫu số.');
  },
});

export const paymentFormsDb = createCatalogDb<PaymentForm>('pf', paymentFormsSeed, {
  check: (input, others) => {
    if (!input.name.trim()) throw new Error('Nhập tên.');
    if (others.some((x) => x.name.toLowerCase() === input.name.trim().toLowerCase())) throw new Error(`"${input.name}" đã tồn tại.`);
  },
});

export const paymentTermsDb = createCatalogDb<PaymentTerm>('pt', [...PAYMENT_TERMS], {
  check: (input, others) => {
    assertUniqueCode(input.code, others, 'Mã điều khoản');
    if (!input.name.trim()) throw new Error('Nhập tên điều khoản.');
    if (input.discountRate < 0 || input.discountRate > 100) throw new Error('Tỷ lệ chiết khấu từ 0 đến 100%.');
    if (input.discountDays > input.creditDays && input.creditDays > 0) throw new Error('Thời hạn hưởng chiết khấu không dài hơn số ngày được nợ.');
  },
  // [GIẢ ĐỊNH] Điều khoản đã ghi trên đơn mua, chứng từ mua thì không xóa.
  blocked: (record) =>
    purchaseStore.vouchers.some((v) => v.paymentTerm === record.code) || purchaseStore.orders.some((o) => o.paymentTerm === record.code)
      ? 'Điều khoản đang được dùng, không thể xóa. Hãy tích "Ngừng theo dõi".'
      : null,
});

export const statCodesDb = createCatalogDb<StatCode>('sc', statCodesSeed, {
  check: (input, others, id) => {
    assertUniqueCode(input.code, others, 'Mã thống kê');
    assertParent(input.parentId, others, id);
  },
  blocked: hasChildren,
});

export const cashFlowItemsDb = createCatalogDb<CashFlowItem>('cf', cashFlowItemsSeed, {
  check: (input, others, id) => {
    assertUniqueCode(input.code, others, 'Mã mục thu/chi');
    if (!input.name.trim()) throw new Error('Nhập tên.');
    assertParent(input.parentId, others, id);
    const parent = others.find((x) => x.id === input.parentId);
    if (parent && parent.kind !== input.kind) throw new Error('"Thuộc" phải cùng loại mục thu hoặc mục chi.');
  },
  blocked: (record, all) =>
    hasChildren(record, all) ??
    (cashStore.vouchers.some((v) => v.lines.some((l) => l.incomeExpenseItem === record.code)) ? 'Mục thu/chi đã có chứng từ, không thể xóa.' : null),
});

const taxDb = (prefix: string, seed: TaxRate[]) =>
  createCatalogDb<TaxRate>(prefix, seed, {
    check: (input, others, id) => {
      assertUniqueCode(input.code, others);
      if (!input.name.trim()) throw new Error('Nhập tên.');
      if (input.rate < 0) throw new Error('Thuế suất không được âm.');
      assertParent(input.parentId, others, id);
    },
    blocked: hasChildren,
  });
export const specialTaxDb = taxDb('st', specialTaxSeed);
export const resourceTaxDb = taxDb('rt', resourceTaxSeed);

export const currenciesDb = createCatalogDb<Currency>('cu', currenciesSeed(), {
  check: (input, others) => {
    assertUniqueCode(input.code, others, 'Mã loại tiền');
    if (!input.name.trim()) throw new Error('Nhập tên loại tiền.');
    if (input.rates.some((r) => !(r.buy > 0) || !(r.sell > 0) || !r.effectiveDate)) throw new Error('Mỗi dòng tỷ giá cần tỷ giá mua, bán và ngày hiệu lực.');
  },
  blocked: (record) => (record.code === 'VND' ? 'Không xóa được đồng tiền hạch toán VND.' : null),
});
