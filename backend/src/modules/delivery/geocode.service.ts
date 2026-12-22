import { Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { guessProvince, normalizeVi } from '@foodland/shared';
import type { Db } from '@/db/client';
import { InjectDb } from '@/db/db.module';

/** Địa chỉ giao có kèm số điện thoại, ghi chú... nên bỏ hết trước khi gửi ra dịch vụ ngoài. */
export function cleanAddress(raw: string): string {
  return raw
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/(?:^|[\s,;.])(?:sdt|sđt|đt|dt|lh|liên hệ|tel|hotline)[\s:.].*$/iu, ' ')
    .replace(/\+?\d[\d .\-/]{7,}\d/g, ' ')
    .replace(/[;|]/g, ',')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*(,\s*)+/g, ', ')
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .slice(0, 300);
}

export type GeoPrecision = 'exact' | 'area' | 'province';
export interface GeoPoint {
  latitude: number;
  longitude: number;
  /** exact: khớp cả địa chỉ; area: chỉ khớp tới phường, quận; province: chỉ tới tỉnh, thành phố. */
  precision: GeoPrecision;
}
export type GeoResult = { state: 'ok'; point: GeoPoint } | { state: 'pending' } | { state: 'none' };

const keyOf = (text: string) => normalizeVi(text).replace(/[^a-z0-9, ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400);

/** Các chuỗi thử lần lượt từ đầy đủ đến thô: bớt dần số nhà, ngõ phía đầu; cuối cùng chỉ còn tỉnh. */
export function candidatesOf(address: string): { text: string; precision: GeoPrecision }[] {
  const cleaned = cleanAddress(address);
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);
  const out: { text: string; precision: GeoPrecision }[] = [];
  for (let i = 0; i < parts.length && parts.length - i >= 2 && out.length < 4; i++) out.push({ text: parts.slice(i).join(', '), precision: i === 0 ? 'exact' : 'area' });
  const province = guessProvince(cleaned);
  if (province) out.push({ text: province, precision: 'province' });
  return out;
}

/** "TP. Hồ Chí Minh" và "Thành phố Hồ Chí Minh" cùng một tỉnh: so phần tên, bỏ tiền tố và dấu câu. */
const provinceCore = (text: string) => normalizeVi(text).replace(/\b(tp|thanh pho|tinh)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
export const sameProvince = (province: string, displayName: string) => provinceCore(displayName).includes(provinceCore(province));

const VN = { minLat: 8, maxLat: 24, minLon: 102, maxLon: 110 };
/** Dịch vụ miễn phí chỉ cho tối đa 1 yêu cầu mỗi giây. */
const GAP_MS = 1_200;

/**
 * Đổi địa chỉ giao hàng thành tọa độ để ghim lên bản đồ. Tra một lần rồi lưu (geocode_cache), nên mỗi địa chỉ chỉ gửi ra ngoài một lần.
 * Việc tra chạy nền, tuần tự, nên lần đầu có thể trả "đang tra" và người xem nạp lại sau vài giây.
 */
@Injectable()
export class GeocodeService {
  private readonly log = new Logger('Geocode');
  private readonly queue = new Map<string, string>();
  private running = false;
  private pausedUntil = 0;

  constructor(@InjectDb() private readonly db: Db) {}

  /** Tắt khi chạy kiểm thử hoặc đặt `GEOCODER_URL=` rỗng (không gửi gì ra ngoài). */
  get enabled(): boolean {
    return !process.env.VITEST && (process.env.GEOCODER_URL ?? 'https://nominatim.openstreetmap.org/search') !== '';
  }

  async resolveMany(addresses: Map<string, string>): Promise<Map<string, GeoResult>> {
    const plans = new Map([...addresses].map(([id, address]) => [id, candidatesOf(address)] as const));
    const keys = [...new Set([...plans.values()].flat().map((c) => keyOf(c.text)))];
    const cached = new Map<string, { latitude: number | null; longitude: number | null }>();
    if (keys.length) {
      const rows = await sql<{ query_key: string; latitude: number | null; longitude: number | null }>`SELECT query_key, latitude, longitude FROM geocode_cache WHERE query_key = ANY(${keys}::text[])`.execute(this.db.withoutPlugins());
      for (const r of rows.rows) cached.set(r.query_key, r);
    }
    const result = new Map<string, GeoResult>();
    for (const [id, plan] of plans) {
      let found: GeoResult = { state: 'none' };
      for (const c of plan) {
        const hit = cached.get(keyOf(c.text));
        if (!hit) {
          if (this.enabled) this.enqueue(keyOf(c.text), c.text);
          found = this.enabled ? { state: 'pending' } : { state: 'none' };
          break;
        }
        if (hit.latitude !== null && hit.longitude !== null) {
          found = { state: 'ok', point: { latitude: hit.latitude, longitude: hit.longitude, precision: c.precision } };
          break;
        }
      }
      result.set(id, found);
    }
    return result;
  }

  private enqueue(key: string, text: string) {
    if (this.queue.size >= 3_000) return;
    this.queue.set(key, text);
    if (!this.running) void this.drain();
  }

  private async drain() {
    this.running = true;
    try {
      while (this.queue.size) {
        const wait = this.pausedUntil - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        const [key, text] = this.queue.entries().next().value as [string, string];
        const point = await this.lookup(text);
        if (point === 'retry') {
          // Dịch vụ bận hoặc mất mạng: nghỉ một phút rồi thử lại, không ghi "không tìm thấy".
          this.pausedUntil = Date.now() + 60_000;
          continue;
        }
        this.queue.delete(key);
        await sql`
          INSERT INTO geocode_cache (query_key, query_text, latitude, longitude) VALUES (${key}, ${text}, ${point?.latitude ?? null}, ${point?.longitude ?? null})
          ON CONFLICT (query_key) DO NOTHING`.execute(this.db.withoutPlugins());
        await new Promise((r) => setTimeout(r, GAP_MS));
      }
    } catch (error) {
      this.log.warn(`Dừng tra tọa độ: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async lookup(text: string): Promise<{ latitude: number; longitude: number } | null | 'retry'> {
    const base = process.env.GEOCODER_URL ?? 'https://nominatim.openstreetmap.org/search';
    const url = `${base}?${new URLSearchParams({ q: `${text}, Việt Nam`, format: 'jsonv2', limit: '1', countrycodes: 'vn', 'accept-language': 'vi' })}`;
    try {
      // Tên ứng dụng chung chung theo quy định của dịch vụ; không kèm thông tin công ty.
      const res = await fetch(url, { headers: { 'User-Agent': 'internal-delivery-map/1.0' }, signal: AbortSignal.timeout(10_000) });
      if (res.status === 429 || res.status >= 500) return 'retry';
      if (!res.ok) return null;
      const body = (await res.json()) as { lat?: string; lon?: string; display_name?: string }[];
      const first = body[0];
      if (!first?.lat || !first.lon) return null;
      const latitude = Number(first.lat);
      const longitude = Number(first.lon);
      if (!(latitude >= VN.minLat && latitude <= VN.maxLat && longitude >= VN.minLon && longitude <= VN.maxLon)) return null;
      // Tên đường, phường trùng nhau ở nhiều tỉnh: nếu địa chỉ ghi tỉnh nào thì kết quả phải nằm đúng tỉnh đó, không thì bỏ.
      const province = guessProvince(text);
      if (province && !sameProvince(province, first.display_name ?? '')) return null;
      return { latitude, longitude };
    } catch {
      return 'retry';
    }
  }
}
