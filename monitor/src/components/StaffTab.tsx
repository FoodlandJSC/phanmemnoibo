import { useState } from 'react';
import { Alert, App as AntdApp, Button, InputNumber, Select, Table, Tag } from 'antd';
import { useClients, useShift, useStaff } from '../hooks';
import type { MonitorClient, StaffMember, StaffProblem } from '../types';
import { fmtNumber } from '../format';
import { clock, ms, TONE } from './format';
import { routeLabel } from './routeLabel';

const SPEEDS = [
  { value: 1, label: 'Như người thật' },
  { value: 5, label: 'Nhanh ×5' },
  { value: 20, label: 'Chạy thử ×20' },
];
const STATE: Record<StaffMember['state'], { label: string; color: string }> = {
  working: { label: 'Đang làm', color: 'green' },
  waiting: { label: 'Chờ việc', color: 'blue' },
  lunch: { label: 'Nghỉ trưa', color: 'gold' },
  offline: { label: 'Gặp lỗi', color: 'red' },
  done: { label: 'Hết ca', color: 'default' },
  off: { label: 'Chưa vào ca', color: 'default' },
};
const KIND: Record<StaffProblem['kind'], { label: string; color: string }> = {
  error: { label: 'Phần mềm báo lỗi', color: 'red' },
  check: { label: 'Số liệu sai', color: 'red' },
  slow: { label: 'Chậm', color: 'gold' },
  duplicate: { label: 'Trùng số', color: 'gold' },
  offline: { label: 'Mất kết nối', color: 'red' },
  tool: { label: 'Lỗi công cụ', color: 'default' },
};

const ago = (at: number) => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  return s < 60 ? `${s} giây trước` : s < 3600 ? `${Math.round(s / 60)} phút trước` : `${Math.round(s / 3600)} giờ trước`;
};

/** Một ô cho một tài khoản trên một máy; nhân viên ảo có thêm việc đang làm và số chứng từ đã lập. */
function Card({ client, staff }: { client?: MonitorClient; staff?: StaffMember }) {
  const running = client?.running[0];
  const last = client?.recent[0];
  const idle = !client || Date.now() - client.lastAt > 10 * 60_000;
  const state = staff ? STATE[staff.state] : running ? { label: 'Đang gọi', color: 'green' } : idle ? { label: 'Không hoạt động', color: 'default' } : { label: 'Đang mở', color: 'blue' };
  const task = staff?.task || (running ? routeLabel(running.method, running.route) : last ? routeLabel(last.method, last.route) : '');
  const since = staff?.taskSince || running?.since || client?.lastAt;
  const failed = (client?.err5 ?? 0) > 0;
  return (
    <section style={{ background: '#fff', border: `1px solid ${failed ? TONE.fail.color : 'var(--fl-border)'}`, borderRadius: 6, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 14 }}>{client?.user || staff?.title}</strong>
        {client?.role && <Tag>{client.role}</Tag>}
        <span style={{ flex: 1 }} />
        <Tag color={state.color}>{state.label}</Tag>
      </header>
      <div className="muted-line">
        {client ? `${client.computer || 'Không rõ máy'} · ${client.os || '?'} · ${client.ip}` : `${staff?.computer} · ${staff?.email}`}
      </div>
      <div style={{ background: 'var(--fl-bg)', borderRadius: 4, padding: '6px 8px', minHeight: 34 }}>
        {task || <span className="muted-line">Chưa có hoạt động</span>}
        {since ? <span className="muted-line"> · {ago(since)}</span> : null}
      </div>
      {staff && Object.keys(staff.counters).length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {Object.entries(staff.counters).map(([name, n]) => <Tag key={name}>{name}: {fmtNumber(n)}</Tag>)}
        </div>
      )}
      {client && (
        <div className="muted-line">
          {fmtNumber(client.count)} yêu cầu · {fmtNumber(client.writes)} lần lưu · <span style={{ color: client.err5 ? TONE.fail.color : undefined }}>{client.err5} lỗi hệ thống</span> · {client.err4} lỗi người dùng · {client.slow} lần chậm · TB {ms(client.avgMs)}, p95 {ms(client.p95Ms)}
        </div>
      )}
      <ul className="activity">
        {staff
          ? staff.actions.slice(0, 12).map((a, i) => <li key={`${a.at}-${i}`} style={{ color: a.ok ? undefined : TONE.fail.color }}><time>{clock(a.at)}</time>{a.text}</li>)
          : client?.recent.map((r) => (
              <li key={r.id} style={{ color: r.status >= 400 ? TONE.fail.color : undefined }}>
                <time>{clock(r.at)}</time>{routeLabel(r.method, r.route)} · {ms(r.ms)}{r.error ? ` · ${r.error}` : ''}
              </li>
            ))}
      </ul>
    </section>
  );
}

export function StaffTab({ window, every }: { window: string; every: number }) {
  const { message } = AntdApp.useApp();
  const clients = useClients(window, every);
  const staff = useStaff(every);
  const { start, stop } = useShift();
  const [hours, setHours] = useState(8);
  const [speed, setSpeed] = useState(1);
  const s = staff.data;
  const run = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      message.success(done);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không làm được.');
    }
  };

  // Ô của nhân viên ảo ghép với số đo theo tên máy; các tài khoản khác (người thật) đứng sau.
  const members = s?.staff ?? [];
  const list = clients.data ?? [];
  const taken = new Set<string>();
  const cards = members.map((member) => {
    const client = list.find((c) => c.computer === member.computer);
    if (client) taken.add(client.id);
    return <Card key={member.key} staff={member} client={client} />;
  });
  const others = list.filter((c) => !taken.has(c.id)).map((c) => <Card key={c.id} client={c} />);

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, background: '#fff', border: '1px solid var(--fl-border)', borderRadius: 6, padding: '8px 12px' }}>
        <strong>Nhân viên ảo (nhiều người bán hàng, một người mua hàng)</strong>
        {s?.running ? (
          <>
            <Tag color="green">Đang trong ca</Tag>
            <span>từ {clock(s.startedAt!)} đến {clock(s.endsAt!)} · {SPEEDS.find((x) => x.value === s.speed)?.label ?? `×${s.speed}`}</span>
            <Button size="small" danger loading={stop.isPending} onClick={() => run(() => stop.mutateAsync(), 'Đã dừng ca.')}>Dừng ca</Button>
          </>
        ) : (
          <>
            <InputNumber size="small" min={0.1} max={24} step={1} value={hours} onChange={(v) => setHours(v ?? 8)} addonAfter="giờ" style={{ width: 110 }} />
            <Select size="small" value={speed} onChange={setSpeed} options={SPEEDS} style={{ width: 150 }} />
            <Button size="small" type="primary" loading={start.isPending} onClick={() => run(() => start.mutateAsync({ hours, speed }), 'Các nhân viên ảo đã vào ca.')}>Bắt đầu ca làm</Button>
          </>
        )}
        <span style={{ flex: 1 }} />
        {s && <span>Tự kiểm sau mỗi chứng từ: <b style={{ color: TONE.ok.color }}>{s.checks.passed} đúng</b>, <b style={{ color: s.checks.failed ? TONE.fail.color : undefined }}>{s.checks.failed} sai</b></span>}
      </div>
      {(staff.isError || clients.isError) && <Alert type="warning" showIcon message={staff.error?.message ?? clients.error?.message} />}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: 10, alignItems: 'start' }}>
        {cards}
        {others}
      </div>
      {!cards.length && !others.length && <span className="muted-line">Chưa có ai đăng nhập trong khoảng đang xem.</span>}

      <Table
        size="small"
        title={() => <strong>Vấn đề phát hiện trong ca</strong>}
        rowKey={(p) => `${p.who}|${p.kind}|${p.text}`}
        dataSource={s?.problems ?? []}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: s?.startedAt ? 'Chưa phát hiện vấn đề nào.' : 'Chưa chạy ca nào.' }}
        columns={[
          { title: 'Lần gần nhất', dataIndex: 'lastAt', width: 100, render: (v: number) => clock(v) },
          { title: 'Loại', dataIndex: 'kind', width: 150, render: (k: StaffProblem['kind']) => <Tag color={KIND[k].color}>{KIND[k].label}</Tag> },
          { title: 'Ai gặp', dataIndex: 'who', width: 170 },
          { title: 'Nội dung', dataIndex: 'text' },
          { title: 'Số lần', dataIndex: 'count', width: 70, align: 'right' },
        ]}
      />
    </div>
  );
}
