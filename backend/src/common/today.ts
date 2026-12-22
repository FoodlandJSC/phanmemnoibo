import dayjs from 'dayjs';

/** Hôm nay theo giờ máy chủ (mặc định giờ Việt Nam, xem `config/env.ts`). Không dùng `toISOString()`: đó là ngày UTC. */
export const todayIso = () => dayjs().format('YYYY-MM-DD');
