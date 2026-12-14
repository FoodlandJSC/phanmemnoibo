import { salesNumberOf, type AuditEntry } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { cashStore } from './cashStore';
import { purchaseStore } from './purchaseStore';
import { quotationStore } from './quotationStore';
import { salesOrderStore } from './salesOrderStore';
import { salesStore } from './salesStore';
import { sessionUser, type UserRecord } from './userStore';

type Machine = Pick<AuditEntry, 'computer' | 'ip'>;

const MACHINES: Record<string, Machine> = {
  ADMIN: { computer: 'PC-VANPHONG', ip: '203.0.113.10' },
  KETOAN: { computer: 'PC-KETOAN', ip: '203.0.113.11' },
  THUKHO: { computer: 'PC-KHO', ip: '203.0.113.12' },
  BANHANG: { computer: 'PC-BANHANG', ip: '203.0.113.13' },
  MUAHANG: { computer: 'PC-MUAHANG', ip: '203.0.113.14' },
};
const machineOf = (userName: string): Machine => MACHINES[userName] ?? MACHINES.ADMIN!;

let sequence = 0;
const nextId = () => `log-${++sequence}`;

/** Lịch sử mẫu dựng từ chứng từ giả có sẵn để số chứng từ trong nhật ký tra được. */
function seed(): AuditEntry[] {
  const rows: AuditEntry[] = [];
  const now = dayjs();
  const push = (userName: string, date: string, object: string, reference: string) => {
    const n = rows.length;
    let at = dayjs(date).hour(8 + (n % 9)).minute((n * 7) % 60);
    if (at.isAfter(now)) at = now.subtract(n % 240, 'minute');
    rows.push({ id: nextId(), userName, at: at.toISOString(), object, action: 'add', reference, detail: '', ...machineOf(userName) });
  };
  for (const o of purchaseStore.orders) push('MUAHANG', o.orderDate, 'Đơn mua hàng', `Số đơn hàng: ${o.orderNo}`);
  for (const v of purchaseStore.vouchers) push('THUKHO', v.voucherDate, `Chứng từ mua hàng ${v.isPaid ? 'thanh toán ngay' : 'chưa thanh toán'}`, `Số chứng từ: ${v.voucherNo}`);
  for (const q of quotationStore.quotes) push('BANHANG', q.quoteDate, 'Báo giá', `Số báo giá: ${q.quoteNo}`);
  for (const o of salesOrderStore.orders) push('BANHANG', o.orderDate, 'Đơn đặt hàng', `Số đơn hàng: ${o.orderNo}`);
  for (const v of salesStore.vouchers) {
    const issue = v.isIssueStock ? `\nSố phiếu xuất: ${v.issueNo}` : '';
    push('BANHANG', v.voucherDate, `Chứng từ bán hàng ${v.isPaid ? 'thu tiền ngay' : 'chưa thu tiền'}`, `Số chứng từ: ${salesNumberOf(v)}${issue}`);
  }
  for (const v of cashStore.vouchers) {
    push('KETOAN', v.voucherDate, `${v.kind === 'receipt' ? 'Phiếu thu' : 'Phiếu chi'}${v.method === 'bank' ? ' tiền gửi' : ''}`, `Số chứng từ: ${v.voucherNo}`);
  }
  for (let day = 0; day < 5; day++) {
    Object.keys(MACHINES).forEach((userName, i) => {
      const at = day === 0 ? now.subtract(30 + i * 11, 'minute') : now.subtract(day, 'day').hour(7).minute(40 + i * 3);
      rows.push({ id: nextId(), userName, at: at.toISOString(), object: 'Hệ thống', action: 'login', reference: '', detail: '', ...machineOf(userName) });
    });
  }
  return rows;
}

export const auditStore: { entries: AuditEntry[] } = { entries: seed() };

/** Ghi một dòng cho người đang đăng nhập (hoặc người chỉ định, ví dụ đăng nhập sai mật khẩu). */
export function addAudit(
  input: Pick<AuditEntry, 'object' | 'action'> & Partial<Pick<AuditEntry, 'reference' | 'detail'>>,
  user: UserRecord | null = sessionUser(),
) {
  if (!user) return;
  const userName = user.profile.userCode;
  auditStore.entries.unshift({
    id: nextId(),
    userName,
    at: new Date().toISOString(),
    reference: '',
    detail: '',
    ...machineOf(userName),
    ...input,
  });
}
