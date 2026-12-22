// Một phiên đăng nhập của nhân viên ảo: gọi đúng API mà giao diện gọi, mỗi người một cookie và một tên máy.

const OS = { darwin: 'Macintosh; Intel Mac OS X 10_15_7', win32: 'Windows NT 10.0; Win64; x64', linux: 'X11; Linux x86_64' };
const USER_AGENT = `Mozilla/5.0 (${OS[process.platform] ?? OS.linux}) Chrome/130.0 NhanVienAo/1.0`;

export class Session {
  cookie = '';

  constructor({ base, computer }) {
    this.base = `${base}/api`;
    this.computer = computer;
  }

  async call(method, path, body) {
    const started = performance.now();
    let status = 0;
    let text = '';
    try {
      const res = await fetch(`${this.base}${path}`, {
        method,
        headers: {
          'user-agent': USER_AGENT,
          'x-computer-name': this.computer,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(this.cookie ? { cookie: this.cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
      status = res.status;
      const set = res.headers.get('set-cookie');
      if (set) this.cookie = set.split(';')[0];
      text = await res.text();
    } catch (error) {
      text = `Không kết nối được (${error.cause?.code ?? error.name})`;
    }
    let data;
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = text;
    }
    const ok = status >= 200 && status < 300;
    return { ok, status, data, ms: Math.round(performance.now() - started), message: ok ? '' : String(data?.message ?? text ?? '').slice(0, 200) };
  }

  login(email, password) {
    this.cookie = '';
    return this.call('POST', '/auth/login', { email, password, remember: false });
  }
}
