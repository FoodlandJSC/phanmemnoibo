import { ADMIN_ROLE, type ActivityAction, type ActivityEntry, type DeviceInfo, type LoginDevice, type UserProfile, type UserStatus } from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';

/** Người dùng giả để thử đăng nhập. Backend chỉ lưu bản băm mật khẩu, không lưu như ở đây. */
export interface UserRecord {
  id: string;
  status: UserStatus;
  password: string;
  employeeId: string | null;
  profile: UserProfile;
}

const DEV_PASSWORD = 'Foodland@123';

const user = (
  id: string,
  roleCode: string,
  email: string,
  lastName: string,
  firstName: string,
  jobTitle: string,
  status: UserStatus = 1,
): UserRecord => ({
  id,
  status,
  password: DEV_PASSWORD,
  employeeId: null,
  profile: {
    userCode: email.split('@')[0].toUpperCase(),
    roleCode,
    roleName: '',
    jobTitle,
    lastName,
    firstName,
    avatar: '',
    birthDate: null,
    gender: 'other',
    phone: `090000000${id.slice(-1)}`,
    phoneVerified: true,
    email,
    emailVerified: true,
    otherPhone: '',
    otherEmail: '',
    address: '',
    postalCode: '',
  },
});

export const users: UserRecord[] = [
  user('u-1', 'ADMIN', 'admin@example.com', 'Quản trị', 'ADMIN', 'Quản trị hệ thống'),
  user('u-2', 'ACCOUNTANT', 'ketoan@example.com', 'Nhân viên', 'Kế toán', 'Kế toán'),
  user('u-3', 'WAREHOUSE', 'thukho@example.com', 'Nhân viên', 'Kho', 'Thủ kho'),
  user('u-4', 'SALES', 'banhang@example.com', 'Nhân viên', 'Bán hàng', 'Nhân viên bán hàng'),
  user('u-5', 'PURCHASING', 'muahang@example.com', 'Nhân viên', 'Mua hàng', 'Nhân viên mua hàng'),
  user('u-7', 'HR', 'nhansu@example.com', 'Nhân viên', 'Nhân sự', 'Nhân sự'),
  user('u-8', 'MARKETING', 'marketing@example.com', 'Nhân viên', 'Marketing', 'Marketing'),
  user('u-9', 'MARKET', 'thitruong@example.com', 'Nhân viên', 'Thị trường', 'Thị trường'),
  user('u-10', 'BOARD', 'giamdoc@example.com', 'Giám', 'Đốc', 'Ban giám đốc'),
  user('u-6', 'SALES', 'ngung@example.com', 'Nhân viên', 'Đã nghỉ', 'Nhân viên bán hàng', 2),
];

export const findByEmail = (email: string) => users.find((u) => u.profile.email.toLowerCase() === email.trim().toLowerCase());

/* Phiên đăng nhập. Backend sẽ dùng cookie httpOnly thay cho phần này. */
const SESSION_KEY = 'foodland.session';

export const sessionUser = (): UserRecord | null => {
  const id = sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY);
  return users.find((u) => u.id === id && u.status === 1) ?? null;
};

export function requireUser(): UserRecord {
  const current = sessionUser();
  if (!current) throw new Error('Phiên đăng nhập đã hết, hãy đăng nhập lại.');
  return current;
}

export function requireAdmin(): UserRecord {
  const current = requireUser();
  if (current.profile.roleCode !== ADMIN_ROLE) throw new Error('Chỉ quản trị viên làm được việc này.');
  return current;
}

export function clearSession() {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}

export function openSession(userId: string, remember: boolean) {
  clearSession();
  (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, userId);
}

/* Thiết bị và nhật ký của từng người. */
export const minutesAgo = (minutes: number) => dayjs().subtract(minutes, 'minute').toISOString();
const SOFTWARE = 'Web nội bộ';
const MACHINES: DeviceInfo[] = [
  { os: 'Windows 11 Pro', computer: 'PC-VANPHONG', ip: '203.0.113.10' },
  { os: 'Windows 10 Pro', computer: 'PC-KETOAN', ip: '203.0.113.11' },
  { os: 'Windows 10 Pro', computer: 'PC-KHO', ip: '203.0.113.12' },
  { os: 'Android 14', computer: 'Điện thoại', ip: '198.51.100.7' },
];

interface UserLogs {
  devices: LoginDevice[];
  activities: ActivityEntry[];
}

const logs = new Map<string, UserLogs>();
let activitySeq = 0;

const entry = (action: ActivityAction, { os, computer, ip }: DeviceInfo, at = minutesAgo(0)): ActivityEntry => {
  activitySeq += 1;
  return { id: `act-${activitySeq}`, at, action, software: SOFTWARE, os, computer, ip };
};

/** Riêng ADMIN có sẵn lịch sử mẫu để thử xem tất cả, phân trang. */
function seedLogs(userId: string): UserLogs {
  const current: LoginDevice = { ...MACHINES[0], id: `${userId}-dv-1`, lastLoginAt: minutesAgo(0), current: true };
  if (userId !== 'u-1') return { devices: [current], activities: [] };
  return {
    devices: [
      current,
      ...Array.from({ length: 30 }, (_, i) => ({
        ...MACHINES[((i + 1) * 5) % MACHINES.length],
        id: `${userId}-dv-${i + 2}`,
        lastLoginAt: minutesAgo((i + 1) * 437),
        current: false,
      })),
    ],
    activities: Array.from({ length: 46 }, (_, i) =>
      entry(i % 11 === 4 ? 'login-failed' : i % 7 === 3 ? 'logout' : 'login', MACHINES[(i * 3) % MACHINES.length], minutesAgo((i + 1) * 311)),
    ),
  };
}

export function logsOf(userId: string): UserLogs {
  let found = logs.get(userId);
  if (!found) {
    found = seedLogs(userId);
    logs.set(userId, found);
  }
  return found;
}

/** Ghi một dòng nhật ký cho máy đang dùng, hoặc cho thiết bị chỉ định. */
export function addActivity(userId: string, action: ActivityAction, device: DeviceInfo = MACHINES[0]) {
  logsOf(userId).activities.unshift(entry(action, device));
}
