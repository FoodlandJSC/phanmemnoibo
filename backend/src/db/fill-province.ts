import path from 'node:path';
import pg from 'pg';
import { canonicalProvince, guessProvince, regionOfProvince } from '@foodland/shared';
import { loadEnv } from '../config/env';

/**
 * Điền Tỉnh/TP và Vùng miền cho khách hàng từ dòng địa chỉ (dữ liệu MISA chỉ có một dòng địa chỉ chung).
 * - Tỉnh đang trống mà địa chỉ nhận ra được tỉnh: điền tỉnh.
 * - Tỉnh viết khác tên chuẩn ("TP HCM"): đổi về tên chuẩn.
 * - Vùng miền đang trống mà biết tỉnh: điền vùng theo tỉnh.
 * Không ghi đè tỉnh, vùng đã có (đã nhập tay thì giữ). Chạy lại nhiều lần được. `--dry` chỉ đếm, không ghi.
 */
export async function fillProvince(connectionString: string, dry = false) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const stats = { customers: 0, provinceFilled: 0, provinceRenamed: 0, regionFilled: 0, noProvince: 0 };
  try {
    const { rows } = await client.query<{ id: string; address: string; province: string; region: string }>(
      `SELECT account_object_id::text AS id, coalesce(address,'') AS address, coalesce(province,'') AS province, coalesce(region,'') AS region
         FROM account_object WHERE is_customer`,
    );
    stats.customers = rows.length;
    await client.query('BEGIN');
    for (const row of rows) {
      let province = row.province.trim();
      let region = row.region.trim();
      if (!province) {
        const guess = guessProvince(row.address);
        if (guess) {
          province = guess;
          stats.provinceFilled++;
        }
      } else {
        const canonical = canonicalProvince(province);
        if (canonical && canonical !== province) {
          province = canonical;
          stats.provinceRenamed++;
        }
      }
      if (!region && province) {
        const found = regionOfProvince(province);
        if (found) {
          region = found;
          stats.regionFilled++;
        }
      }
      if (!province) stats.noProvince++;
      if (province !== row.province.trim() || region !== row.region.trim()) {
        if (!dry) await client.query('UPDATE account_object SET province = $2, region = $3 WHERE account_object_id = $1', [row.id, province || null, region || null]);
      }
    }
    await client.query(dry ? 'ROLLBACK' : 'COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
  return stats;
}

const isMain = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]));
if (isMain) {
  const dry = process.argv.includes('--dry');
  fillProvince(loadEnv().DATABASE_URL, dry).then(
    (s) => console.log(`${dry ? '[chạy thử, chưa ghi] ' : ''}Khách hàng ${s.customers}: điền tỉnh ${s.provinceFilled}, đổi tên chuẩn ${s.provinceRenamed}, điền vùng ${s.regionFilled}, còn chưa biết tỉnh ${s.noProvince}.`),
    (error) => {
      console.error(error);
      process.exit(1);
    },
  );
}
