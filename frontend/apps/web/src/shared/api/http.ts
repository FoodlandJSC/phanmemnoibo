/** Gọi backend. Phiên đăng nhập là cookie httpOnly do backend đặt, FE không giữ token. */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '/api';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Mã máy đọc được do backend kèm theo (vd `two_factor_required`), nếu có. */
    readonly code?: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.', 0);
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? (JSON.parse(text) as unknown) : undefined;
  } catch {
    // Máy chủ trung gian trả trang HTML (máy chủ tắt, đường truyền đứt) thay vì dữ liệu.
    throw new ApiError(
      `Máy chủ chưa sẵn sàng (lỗi ${response.status}). Vui lòng thử lại sau hoặc báo quản trị viên.`,
      response.status,
    );
  }
  if (!response.ok) {
    const { message, code } = (data as { message?: string; code?: string } | undefined) ?? {};
    throw new ApiError(message ?? `Lỗi ${response.status}`, response.status, code);
  }
  return data as T;
}

export const http = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = void>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T = void>(path: string, body?: unknown) => request<T>('PUT', path, body),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
};

/** Chuỗi truy vấn từ object, bỏ giá trị rỗng. */
export const query = (params: Record<string, string | number | undefined>) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length
    ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString()}`
    : '';
};
