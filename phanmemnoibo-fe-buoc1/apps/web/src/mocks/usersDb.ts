import { ADMIN_ROLE, isStrongPassword, PASSWORD_RULE, USER_STATUS_LABELS, type AppUser, type AppUserInput } from '@foodland/shared';
import { changed, describeChanges } from './auditDiff';
import { addAudit } from './auditStore';
import { delay } from './delay';
import { roleOf } from './roleStore';
import { findByEmail, requireAdmin, users, type UserRecord } from './userStore';

let userSeq = 100;

const toAppUser = ({ id, status, employeeId, profile }: UserRecord): AppUser => ({
  id,
  status,
  employeeId,
  userCode: profile.userCode,
  lastName: profile.lastName,
  firstName: profile.firstName,
  email: profile.email,
  phone: profile.phone,
  jobTitle: profile.jobTitle,
  roleCode: profile.roleCode,
});

function check(input: AppUserInput, current?: UserRecord) {
  const code = input.userCode.trim().toUpperCase();
  if (!code) throw new Error('Mã người dùng không được để trống.');
  if (users.some((u) => u !== current && u.profile.userCode.toUpperCase() === code)) throw new Error('Mã người dùng đã tồn tại.');
  if (!input.email.trim()) throw new Error('Email không được để trống.');
  const sameEmail = findByEmail(input.email);
  if (sameEmail && sameEmail !== current) throw new Error('Email này đã có người dùng.');
  if (input.employeeId && users.some((u) => u !== current && u.employeeId === input.employeeId)) {
    throw new Error('Nhân viên này đã có tài khoản.');
  }
  if (!current && !input.password) throw new Error('Chưa đặt mật khẩu.');
  if (input.password && !isStrongPassword(input.password)) throw new Error(PASSWORD_RULE);
}

function apply(record: UserRecord, input: AppUserInput) {
  record.status = input.status;
  record.employeeId = input.employeeId;
  if (input.password) record.password = input.password;
  const emailChanged = record.profile.email !== input.email.trim();
  record.profile = {
    ...record.profile,
    userCode: input.userCode.trim().toUpperCase(),
    lastName: input.lastName.trim(),
    firstName: input.firstName.trim(),
    email: input.email.trim(),
    emailVerified: record.profile.emailVerified && !emailChanged,
    phone: input.phone.trim(),
    jobTitle: input.jobTitle.trim(),
    roleCode: input.roleCode,
  };
}

const reference = (record: UserRecord) => `Mã người dùng: ${record.profile.userCode}`;

/** Không ghi mật khẩu vào nhật ký, chỉ ghi là đã đặt lại. */
function changesOf(before: AppUser, after: AppUser, passwordReset: boolean) {
  const lines = [describeChanges(before, after)];
  if (before.roleCode !== after.roleCode) lines.push(changed('Vai trò', roleOf(before.roleCode).name, roleOf(after.roleCode).name));
  if (before.status !== after.status) lines.push(changed('Trạng thái', USER_STATUS_LABELS[before.status], USER_STATUS_LABELS[after.status]));
  if (passwordReset) lines.push('Đặt lại mật khẩu.');
  return lines.filter(Boolean).join('\n');
}

/** Không xóa người dùng (còn nhật ký, chứng từ); nghỉ việc thì chuyển "Ngừng". */
export const usersDb = {
  async list(): Promise<AppUser[]> {
    await delay(60);
    requireAdmin();
    return users.map(toAppUser);
  },
  async create(input: AppUserInput) {
    await delay();
    requireAdmin();
    check(input);
    const record: UserRecord = {
      id: `u-${userSeq++}`,
      status: input.status,
      employeeId: null,
      password: '',
      profile: {
        userCode: '',
        roleCode: input.roleCode,
        roleName: '',
        jobTitle: '',
        lastName: '',
        firstName: '',
        avatar: '',
        birthDate: null,
        gender: 'other',
        phone: '',
        phoneVerified: false,
        email: '',
        emailVerified: false,
        otherPhone: '',
        otherEmail: '',
        address: '',
        postalCode: '',
      },
    };
    apply(record, input);
    users.push(record);
    addAudit({ object: 'Người dùng', action: 'add', reference: reference(record) });
  },
  async update(id: string, input: AppUserInput) {
    await delay();
    const admin = requireAdmin();
    const record = users.find((u) => u.id === id);
    if (!record) throw new Error('Không tìm thấy người dùng.');
    check(input, record);
    // Tự khóa mình thì không còn ai mở lại được.
    if (record === admin && (input.status !== 1 || input.roleCode !== ADMIN_ROLE)) {
      throw new Error('Không tự ngừng hoặc đổi vai trò của chính mình.');
    }
    const before = toAppUser(record);
    apply(record, input);
    const detail = changesOf(before, toAppUser(record), Boolean(input.password));
    addAudit({ object: 'Người dùng', action: 'edit', reference: reference(record), detail });
  },
};
