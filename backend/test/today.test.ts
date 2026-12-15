import { afterEach, describe, expect, it, vi } from 'vitest';
import { todayIso } from '../src/common/today';
import { loadEnv } from '../src/config/env';
import './helpers';

afterEach(() => vi.useRealTimers());

describe('ngày hôm nay', () => {
  it('theo giờ Việt Nam: 1 giờ sáng ngày 16 (18 giờ ngày 15 UTC) là ngày 16', () => {
    loadEnv();
    vi.useFakeTimers({ now: new Date('2026-12-15T18:00:00Z') });
    expect(todayIso()).toBe('2026-12-16');
  });
});
