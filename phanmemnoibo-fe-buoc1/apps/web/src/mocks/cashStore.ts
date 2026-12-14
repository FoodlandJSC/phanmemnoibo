import { createEmptyCashLine, emptyCashVoucherExtras, type CashVoucher } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { CUSTOMERS_SEED, SUPPLIERS_SEED } from './catalogSeed';

/** Hai phiếu mẫu lập ở Quỹ: một thu hoàn ứng, một chi khác. */
function seed(): CashVoucher[] {
  const day = (back: number) => dayjs().subtract(back, 'day').format(ISO_DATE);
  const customer = CUSTOMERS_SEED[2]!;
  const supplier = SUPPLIERS_SEED[1]!;
  return [
    {
      id: 'cv-sample-1',
      kind: 'receipt',
      ...emptyCashVoucherExtras(),
      method: 'cash',
      bankAccountId: null,
      voucherNo: 'PT03501',
      postingDate: day(2),
      voucherDate: day(2),
      partnerId: customer.id,
      partnerCode: customer.code,
      partnerName: customer.name,
      address: customer.address,
      person: 'Nhân viên giao hàng',
      reason: 'advanceRefund',
      reasonText: 'Thu hoàn ứng',
      employeeId: null,
      attached: '',
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      settlements: [],
      lines: [{ ...createEmptyCashLine(), id: 'cv-sample-1-l', description: 'Thu hoàn ứng tiền mua vật tư', debitAccount: '1111', creditAccount: '141', amount: 1_500_000 }],
    },
    // Thu một phần số dư đầu kỳ của khách, có đối trừ để báo cáo "Ngày thanh toán" có dữ liệu.
    {
      id: 'cv-sample-3',
      kind: 'receipt',
      ...emptyCashVoucherExtras(),
      method: 'cash',
      bankAccountId: null,
      voucherNo: 'PT03502',
      postingDate: day(1),
      voucherDate: day(1),
      partnerId: CUSTOMERS_SEED[1]!.id,
      partnerCode: CUSTOMERS_SEED[1]!.code,
      partnerName: CUSTOMERS_SEED[1]!.name,
      address: CUSTOMERS_SEED[1]!.address,
      person: 'Nhân viên giao hàng',
      reason: 'other',
      reasonText: 'Thu tiền khách hàng',
      employeeId: null,
      attached: '',
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      settlements: [{ docKind: 'opening', docId: 'op-1', amount: 1_000_000, discount: 0 }],
      lines: [{ ...createEmptyCashLine(), id: 'cv-sample-3-l', description: 'Thu tiền công nợ đầu kỳ', debitAccount: '1111', creditAccount: '131', amount: 1_000_000 }],
    },
    {
      id: 'cv-sample-2',
      kind: 'payment',
      ...emptyCashVoucherExtras(),
      method: 'cash',
      bankAccountId: null,
      voucherNo: 'PC03901',
      postingDate: day(1),
      voucherDate: day(1),
      partnerId: supplier.id,
      partnerCode: supplier.code,
      partnerName: supplier.name,
      address: supplier.address,
      person: 'Kế toán',
      reason: 'other',
      reasonText: 'Chi khác',
      employeeId: null,
      attached: '',
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      settlements: [],
      lines: [{ ...createEmptyCashLine(), id: 'cv-sample-2-l', description: 'Chi phí vận chuyển', debitAccount: '642', creditAccount: '1111', amount: 800_000 }],
    },
  ];
}

/** Hai phiếu tiền gửi mẫu: một thu, một ủy nhiệm chi. Số nhỏ hơn số tiếp theo trong ảnh (NTTK12921, UNC11573). */
function bankSeed(): CashVoucher[] {
  const day = (back: number) => dayjs().subtract(back, 'day').format(ISO_DATE);
  const customer = CUSTOMERS_SEED[0]!;
  const supplier = SUPPLIERS_SEED[0]!;
  const base = { ...emptyCashVoucherExtras(), method: 'bank' as const, attached: '', referenceNote: '', currencyCode: 'VND', exchangeRate: 1, settlements: [], person: '', employeeId: null };
  return [
    {
      ...base,
      id: 'cv-bank-1',
      kind: 'receipt',
      bankAccountId: 'ba-1',
      voucherNo: 'NTTK12919',
      postingDate: day(3),
      voucherDate: day(3),
      partnerId: customer.id,
      partnerCode: customer.code,
      partnerName: customer.name,
      address: customer.address,
      reason: 'other',
      reasonText: 'Thu khác',
      lines: [{ ...createEmptyCashLine(), id: 'cv-bank-1-l', description: 'Khách chuyển khoản tiền hàng (mẫu)', debitAccount: '1121', creditAccount: '131', amount: 12_500_000, partnerId: customer.id, partnerCode: customer.code, partnerName: customer.name }],
    },
    {
      ...base,
      id: 'cv-bank-2',
      kind: 'payment',
      bankPayMethod: 'transfer',
      bankAccountId: 'ba-1',
      voucherNo: 'UNC11571',
      postingDate: day(2),
      voucherDate: day(2),
      partnerId: supplier.id,
      partnerCode: supplier.code,
      partnerName: supplier.name,
      address: supplier.address,
      reason: 'other',
      reasonText: 'Chi khác',
      lines: [{ ...createEmptyCashLine(), id: 'cv-bank-2-l', description: 'Chuyển khoản trả tiền hàng (mẫu)', debitAccount: '331', creditAccount: '1121', amount: 4_200_000, partnerId: supplier.id, partnerCode: supplier.code, partnerName: supplier.name }],
    },
  ];
}

/** Phiếu thu, phiếu chi lập ở Quỹ và Ngân hàng, trong bộ nhớ. */
export const cashStore = { vouchers: [...seed(), ...bankSeed()] };

/** Số phiếu thu (PT) hoặc phiếu chi (PC) đã dùng ở Quỹ, để các chứng từ khác không trùng. */
export const cashNumbersOf = (prefix: 'PT' | 'PC') =>
  cashStore.vouchers.map((v) => v.voucherNo).filter((n) => n.startsWith(prefix));
