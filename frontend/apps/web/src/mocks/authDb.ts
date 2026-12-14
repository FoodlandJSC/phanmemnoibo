import type { LoginInput, Session } from '@foodland/shared';
import { addAudit } from './auditStore';
import { clone, delay } from './delay';
import { roleOf } from './roleStore';
import { addActivity, clearSession, findByEmail, logsOf, minutesAgo, openSession, sessionUser } from './userStore';

export const authDb = {
  /** Người đang đăng nhập, null nếu chưa đăng nhập. */
  async session(): Promise<Session | null> {
    await delay(40);
    const user = sessionUser();
    return user ? { userId: user.id, role: clone(roleOf(user.profile.roleCode)) } : null;
  },
  async login({ email, password, remember }: LoginInput): Promise<void> {
    await delay();
    const user = findByEmail(email);
    if (!user || user.password !== password) {
      if (user) {
        addActivity(user.id, 'login-failed');
        addAudit({ object: 'Hệ thống', action: 'login-failed' }, user);
      }
      throw new Error('Email hoặc mật khẩu không đúng.');
    }
    if (user.status !== 1) throw new Error('Tài khoản đã ngừng. Hãy liên hệ quản trị viên.');
    openSession(user.id, remember);
    const current = logsOf(user.id).devices.find((d) => d.current);
    if (current) current.lastLoginAt = minutesAgo(0);
    addActivity(user.id, 'login');
    addAudit({ object: 'Hệ thống', action: 'login' }, user);
  },
  async logout() {
    await delay(60);
    const user = sessionUser();
    if (user) {
      addActivity(user.id, 'logout');
      addAudit({ object: 'Hệ thống', action: 'logout' }, user);
    }
    clearSession();
  },
};
