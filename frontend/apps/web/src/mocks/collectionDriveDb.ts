import type { CollectionDrive, CollectionDriveInput } from '@foodland/shared';
import { clone, delay } from './delay';
import { debtsDb } from './debtsDb';

const drives: CollectionDrive[] = [];

export const collectionDriveDb = {
  /** Tổng phải thu của khách hàng tính đến `asOf`, dùng điền sẵn "Tổng công nợ". */
  async totalReceivable(asOf: string): Promise<number> {
    const rows = await debtsDb.list('receivable', asOf);
    return rows.reduce((sum, row) => sum + Math.max(row.balance, 0), 0);
  },

  async create(input: CollectionDriveInput): Promise<CollectionDrive> {
    await delay();
    const name = input.name.trim();
    if (!name) throw new Error('Tên đợt thu nợ không được để trống.');
    if (input.toDate < input.fromDate) throw new Error('Đến ngày phải sau hoặc bằng Từ ngày.');
    if (drives.some((d) => d.name.toLowerCase() === name.toLowerCase())) throw new Error(`Đã có đợt thu nợ "${name}".`);
    const drive: CollectionDrive = {
      ...input,
      name,
      id: `dtn-${drives.length + 1}`,
      createdAt: new Date().toISOString(),
    };
    drives.push(drive);
    return clone(drive);
  },
};
