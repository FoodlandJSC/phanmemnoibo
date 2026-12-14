import type { DebtNetting, DebtOffset } from '@foodland/shared';

/** Các lần đối trừ chứng từ và chứng từ bù trừ công nợ. Chưa có dữ liệu mẫu: lập từ Bán hàng, Mua hàng. */
export const debtOffsetStore: { offsets: DebtOffset[]; nettings: DebtNetting[] } = { offsets: [], nettings: [] };
