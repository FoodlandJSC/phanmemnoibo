import dayjs from 'dayjs';

export const ISO_DATE = 'YYYY-MM-DD';
export const DISPLAY_DATE = 'DD/MM/YYYY';

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

/** 1234567.5 -> "1.234.567,5" */
export function fmtNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  return numberFormat.format(value);
}

/** '2026-11-20' -> '20/11/2026' */
export function fmtDate(iso: string | null | undefined): string {
  return iso ? dayjs(iso).format(DISPLAY_DATE) : '';
}
