import type { LoginInput, Session } from '@foodland/shared';
import { authDb } from '@/mocks/authDb';
import { clearSession, findByEmail, openSession } from '@/mocks/userStore';
import { ApiError, http, USE_BACKEND } from '@/shared/api/http';

/**
 * Tạm thời: các trang chưa nối backend vẫn đọc "người đang đăng nhập" từ dữ liệu giả.
 * Đăng nhập thật xong thì gắn phiên giả vào người dùng giả cùng email (nếu có) để các trang đó không báo hết phiên.
 */
const bridgeMock = (email: string, remember: boolean) => {
  const mock = findByEmail(email);
  if (mock) openSession(mock.id, remember);
};

const real: typeof authDb = {
  async session(): Promise<Session | null> {
    try {
      return await http.get<Session>('/auth/session');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  async login(input: LoginInput) {
    await http.post('/auth/login', input);
    bridgeMock(input.email, input.remember);
  },
  async logout() {
    await http.post('/auth/logout').catch(() => undefined); // phiên đã hết thì coi như đã thoát
    clearSession();
  },
};

/** Chọn dữ liệu giả hay backend thật theo VITE_USE_BACKEND. */
export const authApi = USE_BACKEND ? real : authDb;
