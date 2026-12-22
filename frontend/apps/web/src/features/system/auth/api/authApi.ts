import type { LoginChallenge, LoginCodeInput, LoginInput, Session } from '@foodland/shared';
import { ApiError, http } from '@/shared/api/http';

export const authApi = {
  async session(): Promise<Session | null> {
    try {
      return await http.get<Session>('/auth/session');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  /** Vào được thì không có nội dung; tài khoản bật 2 yếu tố thì trả lần chờ nhập mã gửi về email. */
  login: (input: LoginInput) => http.post<LoginChallenge | undefined>('/auth/login', input),
  verify: (input: LoginCodeInput) => http.post<void>('/auth/login/verify', input),
  resend: (challenge: string) => http.post<LoginChallenge>('/auth/login/resend', { challenge }),
  async logout(): Promise<void> {
    await http.post('/auth/logout').catch(() => undefined); // phiên đã hết thì coi như đã thoát
  },
};
