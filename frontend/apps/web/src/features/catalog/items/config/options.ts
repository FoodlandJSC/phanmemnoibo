import { ITEM_TYPE_LABELS } from '@foodland/shared';

const toOptions = (values: string[]) => values.map((value) => ({ value }));

export const TYPE_OPTIONS = Object.entries(ITEM_TYPE_LABELS).map(([value, label]) => ({ value, label }));

/** Theo ảnh MISA (còn cuộn được); vẫn gõ tự do được. */
export const WARRANTY_OPTIONS = toOptions([
  '1 tháng', '2 tháng', '3 tháng', '6 tháng', '9 tháng', '1 năm', '2 năm', '3 năm',
]);

/** [GIẢ ĐỊNH] Chưa có Hệ thống tài khoản: gợi ý vài tài khoản thường dùng, vẫn gõ tự do được. */
export const ACCOUNT_OPTIONS = {
  inventory: toOptions(['152', '153', '155', '1561']),
  revenue: toOptions(['5111', '5112', '5113', '5118']),
  discount: toOptions(['5211']),
  allowance: toOptions(['5213']),
  returns: toOptions(['5212']),
  expense: toOptions(['632', '641', '642']),
};

/** [GIẢ ĐỊNH] Ảnh chưa thấy danh sách thuế suất của MISA. */
export const VAT_OPTIONS = [0, 5, 8, 10].map((value) => ({ value, label: `${value}%` }));
