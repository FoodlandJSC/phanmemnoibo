const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
export const fmtNumber = (value: number) => numberFormat.format(value + 0);
