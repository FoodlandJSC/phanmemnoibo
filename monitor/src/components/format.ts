import type { MonitorCheckStatus } from '../types';
import { fmtNumber } from '../format';

export const ms = (value: number) => `${fmtNumber(Math.round(value * 10) / 10)} ms`;
export const clock = (at: number) => new Date(at).toLocaleTimeString('vi-VN', { hour12: false });
export const dateTime = (at: number | string) => new Date(at).toLocaleString('vi-VN', { hour12: false });

export function uptime(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d} ngày ${h} giờ` : h ? `${h} giờ ${m} phút` : m ? `${m} phút ${seconds % 60} giây` : `${seconds} giây`;
}

export function bytes(n: number) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.round(n / 1024)} KB`;
}

/** Màu trạng thái dùng chung; luôn đi kèm biểu tượng và chữ, không chỉ dựa vào màu. */
export const TONE = {
  ok: { color: '#2f855a', bg: '#e8f3ec', icon: '✔', label: 'Tốt' },
  warn: { color: '#9c6a0b', bg: '#fdf3d9', icon: '▲', label: 'Chú ý' },
  fail: { color: '#c53030', bg: '#fdeaea', icon: '✘', label: 'Có vấn đề' },
  info: { color: '#5b6e63', bg: '#eef2ef', icon: 'ⓘ', label: 'Thông tin' },
} as const;

export const toneOf = (status: MonitorCheckStatus) => TONE[status];
