import type { LoginInput, Session } from '@foodland/shared';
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
  login: (input: LoginInput) => http.post<void>('/auth/login', input),
  async logout(): Promise<void> {
    await http.post('/auth/logout').catch(() => undefined); // phiên đã hết thì coi như đã thoát
  },
};
