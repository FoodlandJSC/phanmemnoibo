import {
  ACTIVITY_LABELS,
  isStrongPassword,
  PASSWORD_RULE,
  type DeviceInfo,
  type LoginField,
  type LogPage,
  type LogQuery,
  type PasswordChangeInput,
  type ProfileInput,
  type UserProfile,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { clone, delay } from './delay';
import { roleOf } from './roleStore';
import { addActivity, findByEmail, logsOf, requireUser } from './userStore';

function queryLog<T extends DeviceInfo>(rows: T[], query: LogQuery, timeOf: (row: T) => string, extra: (row: T) => string = () => ''): LogPage<T> {
  const search = query.search.trim().toLocaleLowerCase('vi');
  const found = rows.filter((row) => {
    const day = dayjs(timeOf(row)).format(ISO_DATE);
    if (query.from && day < query.from) return false;
    if (query.to && day > query.to) return false;
    return !search || `${row.os} ${row.computer} ${row.ip} ${extra(row)}`.toLocaleLowerCase('vi').includes(search);
  });
  const start = (query.page - 1) * query.pageSize;
  return { items: clone(found.slice(start, start + query.pageSize)), total: found.length };
}

/** Hồ sơ, thiết bị, nhật ký của người đang đăng nhập. */
export const profileDb = {
  async get(): Promise<UserProfile> {
    await delay(60);
    const { profile } = requireUser();
    return clone({ ...profile, roleName: roleOf(profile.roleCode).name });
  },
  async save(input: ProfileInput) {
    await delay();
    if (!input.firstName.trim()) throw new Error('Tên không được để trống.');
    const user = requireUser();
    user.profile = { ...user.profile, ...input };
  },
  async saveAvatar(avatar: string) {
    await delay();
    const user = requireUser();
    user.profile = { ...user.profile, avatar };
  },
  async changeLogin(field: LoginField, value: string) {
    await delay();
    const user = requireUser();
    if (!value.trim()) throw new Error('Thông tin đăng nhập không được để trống.');
    if (value === user.profile[field]) return;
    if (field === 'email' && findByEmail(value) && findByEmail(value) !== user) throw new Error('Email này đã có người dùng.');
    // Giá trị mới chưa được xác thực; việc gửi mã xác thực làm ở backend.
    user.profile = { ...user.profile, [field]: value, [`${field}Verified`]: false };
  },
  async changePassword({ current, next, confirm }: PasswordChangeInput) {
    await delay();
    const user = requireUser();
    if (current !== user.password) throw new Error('Mật khẩu hiện tại không đúng.');
    if (!isStrongPassword(next)) throw new Error(PASSWORD_RULE);
    if (next === current) throw new Error('Mật khẩu mới phải khác mật khẩu hiện tại.');
    if (next !== confirm) throw new Error('Xác nhận mật khẩu mới không khớp.');
    user.password = next;
    addActivity(user.id, 'password');
  },
  async devices(query: LogQuery) {
    await delay(60);
    return queryLog(logsOf(requireUser().id).devices, query, (d) => d.lastLoginAt);
  },
  async logoutDevices(ids: string[]) {
    await delay();
    const { id } = requireUser();
    const logs = logsOf(id);
    const removed = logs.devices.filter((d) => !d.current && ids.includes(d.id));
    logs.devices = logs.devices.filter((d) => !removed.includes(d));
    removed.forEach((d) => addActivity(id, 'logout', d));
  },
  async activities(query: LogQuery) {
    await delay(60);
    return queryLog(logsOf(requireUser().id).activities, query, (a) => a.at, (a) => ACTIVITY_LABELS[a.action]);
  },
};
