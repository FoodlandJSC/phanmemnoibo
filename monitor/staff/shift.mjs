// Một ca làm của hai nhân viên ảo (bán hàng, mua hàng), mỗi người đăng nhập tài khoản và máy riêng.
// Nhịp như người thật: có lúc nghe điện thoại, gõ chứng từ, tra cứu, nghỉ; nghỉ trưa 12:00–13:00.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Session } from './api.mjs';
import { PurchasingStaff } from './purchasing.mjs';
import { SalesStaff } from './sales.mjs';
import { WarehouseStaff } from './warehouse.mjs';
import { addDays, pick, today } from './util.mjs';

const BASE_PEOPLE = [
  { key: 'sales', title: 'Nhân viên bán hàng', email: 'banhang.ao@foodland.local', userCode: 'NVAOBAN', firstName: 'Bán hàng', roleCode: 'SALES', computer: 'PC-BANHANG-AO', Staff: SalesStaff },
  { key: 'purchasing', title: 'Nhân viên mua hàng', email: 'muahang.ao@foodland.local', userCode: 'NVAOMUA', firstName: 'Mua hàng', roleCode: 'PURCHASING', computer: 'PC-MUAHANG-AO', Staff: PurchasingStaff },
  { key: 'warehouse', title: 'Thủ kho và người giao hàng', email: 'giaohang.ao@foodland.local', userCode: 'NVAOGIAO', firstName: 'Giao hàng', roleCode: 'WAREHOUSE', computer: 'PC-KHO-AO', Staff: WarehouseStaff },
];

/** Thêm `extra` nhân viên bán hàng nữa, mỗi người lập `docsPerDay` chứng từ một ngày (thử tải vượt mức thực tế). */
export function crew(extra = 0, docsPerDay = 50) {
  const people = [...BASE_PEOPLE];
  for (let n = 2; n < 2 + extra; n++) {
    people.splice(n - 1, 0, {
      key: `sales${n}`, title: `Nhân viên bán hàng ${n}`, email: `banhang.ao${n}@foodland.local`, userCode: `NVAOBAN${n}`, firstName: `Bán hàng ${n}`, roleCode: 'SALES', computer: `PC-BANHANG-AO-${n}`, Staff: SalesStaff, docsPerDay,
    });
  }
  return people;
}
const SLOW_MS = 3000;
/** Báo cáo nạp toàn bộ dữ liệu nên được chờ lâu hơn thao tác thường. */
const SLOW_REPORT_MS = 10_000;
const KEEP_ACTIONS = 60;
const KEEP_PROBLEMS = 200;
/** Ngày làm thật: 8 giờ trừ 1 giờ nghỉ trưa. */
const WORKING_MS = 7 * 3_600_000;
const STOPPED = Symbol('dừng ca');

class Stop extends Error {
  constructor() {
    super('Dừng ca');
    this.code = STOPPED;
  }
}
/** Lỗi đã ghi vào danh sách vấn đề, chỉ cần bỏ lượt. */
class Reported extends Error {}

/** Một người đang làm việc: trạng thái hiện tại, nhật ký việc đã làm, số chứng từ đã lập. */
class Worker {
  state = 'off';
  task = '';
  taskSince = 0;
  actions = [];
  lunchMs = 0;
  counters = {};

  constructor(shift, person) {
    this.shift = shift;
    this.person = person;
    this.session = new Session({ base: shift.target, computer: person.computer });
    this.staff = new person.Staff(this);
  }

  scaled(ms) {
    return ms / this.shift.speed;
  }

  setTask(state, task) {
    this.state = state;
    this.task = task;
    this.taskSince = Date.now();
    this.shift.changed();
  }

  async sleep(ms) {
    const { signal } = this.shift.abort;
    if (signal.aborted) throw new Stop();
    await new Promise((resolve, reject) => {
      const done = () => {
        signal.removeEventListener('abort', stop);
        resolve();
      };
      const timer = setTimeout(done, ms);
      const stop = () => {
        clearTimeout(timer);
        reject(new Stop());
      };
      signal.addEventListener('abort', stop, { once: true });
    });
  }

  /** Thời gian đọc, nghĩ, gõ trước khi bấm lưu (giây, ở tốc độ như người thật). */
  async think(task, minSeconds, maxSeconds) {
    this.setTask('working', task);
    await this.sleep(this.scaled((minSeconds + Math.random() * (maxSeconds - minSeconds)) * 1000));
  }

  note(text, ok = true) {
    this.actions.unshift({ at: Date.now(), text, ok });
    this.actions.length = Math.min(this.actions.length, KEEP_ACTIONS);
    this.shift.log(`${this.person.title}: ${text}`);
    this.shift.changed();
  }

  /** Số chứng từ bán đã lập (chỉ nhân viên bán khai báo `documents`). */
  documents() {
    return (this.staff.documents ?? []).reduce((sum, name) => sum + (this.counters[name] ?? 0), 0);
  }

  count(name) {
    this.counters[name] = (this.counters[name] ?? 0) + 1;
  }

  problem(kind, text) {
    this.shift.problem(this.person, kind, text);
  }

  /** Phần mềm trả lời sai, lỗi hoặc chậm thì ghi lại cho người giám sát. */
  check(res, label) {
    const limit = label.includes('báo cáo') ? SLOW_REPORT_MS : SLOW_MS;
    // Không ghi số giây vào nội dung để các lần chậm của cùng một việc gộp thành một dòng.
    if (res.ms > limit) this.problem('slow', `${label}: chậm hơn ${limit / 1000} giây`);
    if (res.ok) return res;
    this.problem(res.status === 0 ? 'offline' : 'error', `${label}: ${res.status ? `HTTP ${res.status} ` : ''}${res.message}`);
    this.note(`${label} không được: ${res.message}`, false);
    throw new Reported(res.message);
  }

  async request(label, method, path, body) {
    let res = await this.session.call(method, path, body);
    if (res.status === 401) {
      await this.login();
      res = await this.session.call(method, path, body);
    }
    return this.check(res, label);
  }

  get(label, path) {
    return this.request(label, 'GET', path);
  }

  post(label, path, body) {
    return this.request(label, 'POST', path, body);
  }

  /** Lập chứng từ; trùng số vì người khác vừa lấy cùng số thì lấy số mới và lưu lại như người thật. */
  async create(label, path, build) {
    for (let attempt = 1; ; attempt++) {
      const res = await this.session.call('POST', path, await build());
      if (res.status === 409 && attempt < 5) {
        this.problem('duplicate', `${label}: ${res.message} (lấy số mới rồi lưu lại)`);
        await this.sleep(this.scaled(2000 + Math.random() * 4000));
        continue;
      }
      return this.check(res, label).data;
    }
  }

  verify(title, ok, detail) {
    this.shift.checks[ok ? 'passed' : 'failed']++;
    if (!ok) {
      this.problem('check', `${title}: ${detail}`);
      this.note(`Kiểm tra sai — ${title}: ${detail}`, false);
    }
  }

  async login() {
    const res = await this.session.login(this.person.email, this.shift.password);
    this.check(res, 'Đăng nhập');
  }

  async lunch() {
    const now = new Date();
    if (this.shift.speed !== 1 || now.getHours() !== 12) return;
    this.setTask('lunch', 'Nghỉ trưa đến 13:00');
    const back = new Date(now);
    back.setHours(13, 0, 0, 0);
    await this.sleep(back - now);
    this.lunchMs += back - now;
  }

  async run() {
    let ready = false;
    let rounds = 0;
    try {
      while (Date.now() < this.shift.endsAt) {
        try {
          if (!ready) {
            this.setTask('working', 'Đăng nhập, mở phần mềm');
            await this.login();
            await this.staff.prepare();
            this.note('Vào ca, đã đăng nhập');
            ready = true;
          }
          await this.lunch();
          await this.staff.step();
          if (++rounds % 6 === 1 && this.staff.checkPrivacy) await this.staff.checkPrivacy(this.shift.othersVoucherId);
          this.setTask('waiting', 'Nghỉ tay, chờ việc');
          const perDay = this.person.docsPerDay ?? this.shift.docsPerDay;
          if (this.staff.documents) {
            // Bám lịch: đến giờ này lẽ ra đã lập bao nhiêu chứng từ bán. Làm trước lịch thì nghỉ bù; chậm hơn lịch thì làm tiếp ngay.
            const worked = (Date.now() - this.shift.startedAt - this.lunchMs) * this.shift.speed;
            const ahead = this.documents() - (perDay * worked) / WORKING_MS;
            const rest = ahead > 0 ? Math.min((ahead * WORKING_MS) / perDay, 20 * 60_000) : 15_000 + Math.random() * 30_000;
            await this.sleep(this.scaled(rest));
          } else {
            // Việc xem, tra cứu: vài phút một việc; thỉnh thoảng rời bàn lâu hơn.
            await this.sleep(this.scaled((Math.random() < 0.08 ? 8 + Math.random() * 7 : 1 + Math.random() * 2) * 60_000));
          }
        } catch (error) {
          if (error.code === STOPPED) throw error;
          if (!(error instanceof Reported)) {
            this.problem('tool', `Công cụ nhân viên ảo gặp lỗi: ${error.stack?.split('\n').slice(0, 2).join(' ')}`);
            this.note(`Lỗi công cụ: ${error.message}`, false);
          }
          this.setTask('offline', 'Gặp lỗi, lát nữa làm tiếp');
          await this.sleep(Math.max(5000, this.scaled(60_000)));
        }
      }
      this.setTask('done', 'Hết ca');
      this.note('Hết ca, đã ra về');
      await this.session.call('POST', '/auth/logout', {});
    } catch (error) {
      if (error.code !== STOPPED) throw error;
      this.setTask('off', 'Đã dừng ca');
      this.note('Dừng ca theo yêu cầu');
      await this.session.call('POST', '/auth/logout', {});
    }
  }

  snapshot() {
    return { key: this.person.key, title: this.person.title, email: this.person.email, computer: this.person.computer, state: this.state, task: this.task, taskSince: this.taskSince, counters: this.counters, actions: this.actions };
  }
}

export class Shift {
  workers = [];
  problems = [];
  checks = { passed: 0, failed: 0 };
  running = false;
  startedAt = null;
  endsAt = null;
  speed = 1;
  abort = new AbortController();
  othersVoucherId = null;

  constructor({ target, password, adminEmail, adminPassword, dataFile, reconcile, docsPerDay = 50, extraSales = 0, extraDocsPerDay = 50, log = () => {} }) {
    Object.assign(this, { target, password, adminEmail, adminPassword, dataFile, reconcile, docsPerDay, log });
    this.people = crew(extraSales, extraDocsPerDay);
    if (existsSync(dataFile)) {
      try {
        this.previous = { ...JSON.parse(readFileSync(dataFile, 'utf8')), running: false };
      } catch {
        this.previous = null;
      }
    }
  }

  problem(person, kind, text) {
    const who = person?.title ?? 'Đối soát';
    const same = this.problems.find((p) => p.who === who && p.kind === kind && p.text === text);
    if (same) {
      same.count++;
      same.lastAt = Date.now();
    } else {
      this.problems.unshift({ who, kind, text, count: 1, firstAt: Date.now(), lastAt: Date.now() });
      this.problems.length = Math.min(this.problems.length, KEEP_PROBLEMS);
    }
    this.log(`  ! ${who}: ${text}`);
    this.changed();
  }

  changed() {
    if (this.saving) return;
    this.saving = setTimeout(() => {
      this.saving = null;
      this.save();
    }, 2000);
    this.saving.unref?.();
  }

  save() {
    mkdirSync(dirname(this.dataFile), { recursive: true });
    writeFileSync(this.dataFile, JSON.stringify(this.status()));
  }

  status() {
    if (!this.startedAt) return this.previous ?? { running: false, staff: [], problems: [], checks: this.checks };
    return { running: this.running, startedAt: this.startedAt, endsAt: this.endsAt, speed: this.speed, target: this.target, staff: this.workers.map((w) => w.snapshot()), problems: this.problems, checks: this.checks };
  }

  /** Chưa có tài khoản nhân viên ảo thì dùng tài khoản quản trị tạo một lần. */
  async ensureAccounts() {
    const admin = new Session({ base: this.target, computer: 'PC-GIAMSAT' });
    let loggedIn = false;
    for (const person of this.people) {
      const session = new Session({ base: this.target, computer: person.computer });
      const tried = await session.login(person.email, this.password);
      if (tried.ok) {
        await session.call('POST', '/auth/logout', {});
        continue;
      }
      if (tried.status === 0) throw new Error(`Không kết nối được phần mềm tại ${this.target}.`);
      if (!loggedIn) {
        const res = await admin.login(this.adminEmail, this.adminPassword);
        if (!res.ok) throw new Error(`Chưa có tài khoản ${person.email} và không đăng nhập được quản trị để tạo (${res.message}). Đặt STAFF_ADMIN_EMAIL, STAFF_ADMIN_PASSWORD trong monitor/.env.`);
        loggedIn = true;
      }
      const made = await admin.call('POST', '/users', { userCode: person.userCode, lastName: 'NV ảo', firstName: person.firstName, email: person.email, roleCode: person.roleCode, status: 1, password: this.password });
      if (!made.ok) throw new Error(`Không tạo được tài khoản ${person.email}: ${made.message}. Nếu tài khoản đã có, đặt đúng mật khẩu vào STAFF_PASSWORD trong monitor/.env.`);
      this.log(`Đã tạo tài khoản ${person.email}`);
    }
    if (loggedIn) await admin.call('POST', '/auth/logout', {});
  }

  /** Một chứng từ bán không phải của nhân viên ảo, để thử phân quyền. Người mua hàng được xem mọi chứng từ bán. */
  async findOthersVoucher() {
    const buyer = this.people.find((p) => p.key === 'purchasing');
    const session = new Session({ base: this.target, computer: buyer.computer });
    if (!(await session.login(buyer.email, this.password)).ok) return null;
    const res = await session.call('GET', `/sales-vouchers?from=${addDays(today(), -120)}&to=${addDays(today(), -30)}`);
    await session.call('POST', '/auth/logout', {});
    return res.ok && res.data.length ? pick(res.data).id : null;
  }

  async start({ hours = 8, speed = 1 } = {}) {
    if (this.running || this.starting) throw new Error('Ca làm đang chạy.');
    this.starting = true;
    try {
      await this.ensureAccounts();
      this.othersVoucherId = await this.findOthersVoucher();
    } finally {
      this.starting = false;
    }
    this.speed = Math.min(Math.max(Number(speed) || 1, 1), 60);
    this.startedAt = Date.now();
    this.endsAt = this.startedAt + Math.min(Math.max(Number(hours) || 8, 0.05), 24) * 3_600_000;
    this.abort = new AbortController();
    this.problems = [];
    this.checks = { passed: 0, failed: 0 };
    this.running = true;
    this.workers = this.people.map((person) => new Worker(this, person));
    // Máy Mac ngủ thì ca làm đứng lại: giữ máy thức trong lúc đang chạy.
    if (process.platform === 'darwin') {
      this.awake = spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
      this.awake.on('error', () => {});
    }
    this.log(`Bắt đầu ca ${((this.endsAt - this.startedAt) / 3_600_000).toFixed(1)} giờ, tốc độ ×${this.speed}, phần mềm ${this.target}`);
    this.done = Promise.all([...this.workers.map((w) => w.run()), this.watchNumbers()])
      .catch((error) => this.problem(null, 'tool', error.message))
      .finally(() => {
        this.running = false;
        this.awake?.kill();
        this.save();
        this.log('Ca làm kết thúc.');
      });
    return this.status();
  }

  /** Đối soát số liệu đầu ca rồi 30 phút một lần; chỉ báo phép nào đang khớp mà thành lệch. */
  async watchNumbers() {
    if (!this.reconcile) return;
    let baseline = null;
    const { signal } = this.abort;
    const worker = this.workers[0];
    try {
      while (Date.now() < this.endsAt && !signal.aborted) {
        try {
          const results = await this.reconcile();
          const failed = results.filter((c) => c.status === 'fail');
          if (!baseline) baseline = new Set(failed.map((c) => c.title));
          else for (const c of failed) if (!baseline.has(c.title)) this.problem(null, 'check', `Số liệu lệch: ${c.title} — ${c.summary}`);
        } catch (error) {
          this.problem(null, 'tool', `Không đối soát được số liệu: ${error.message}`);
        }
        await worker.sleep(Math.min(worker.scaled(30 * 60_000), Math.max(1000, this.endsAt - Date.now())));
      }
    } catch (error) {
      if (error.code !== STOPPED) throw error;
    }
  }

  async stop() {
    if (!this.running) return this.status();
    this.abort.abort();
    await this.done;
    return this.status();
  }
}
