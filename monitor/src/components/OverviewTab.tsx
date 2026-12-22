import type { MonitorOverview } from '../types';
import { Alert, Spin } from 'antd';
import { fmtNumber } from '../format';
import { useChecks, useOverview, useStaff } from '../hooks';
import { clock, ms, TONE, uptime } from './format';
import { MiniChart } from './MiniChart';
import { Tile, Tiles } from './Tile';

interface Props {
  window: string;
  every: number;
  onOpenChecks: () => void;
  onOpenStaff: () => void;
}

const GREEN = '#2f855a';
const BLUE = '#3b6fa8';
const RED = '#c53030';
const AMBER = '#b7791f';

/** Đánh giá chung: lỗi hệ thống hoặc đối soát lệch là "có vấn đề"; chậm, nghẽn kết nối là "chú ý". */
function verdict(o: MonitorOverview, failedChecks: number, staffProblems: number) {
  const problems: string[] = [];
  const notes: string[] = [];
  if (o.window.err5 > 0) problems.push(`${o.window.err5} lỗi hệ thống (5xx) trong khoảng đang xem`);
  if (failedChecks > 0) problems.push(`${failedChecks} phép đối soát số liệu bị lệch`);
  if (staffProblems > 0) problems.push(`nhân viên ảo phát hiện ${staffProblems} vấn đề (lỗi hoặc số sai), xem tab Người dùng & thiết bị`);
  if (o.window.p95Ms > o.thresholds.slowRequestMs) notes.push(`p95 ${ms(o.window.p95Ms)} vượt ${o.thresholds.slowRequestMs} ms`);
  if ((o.db.pool?.waiting ?? 0) > 0) notes.push(`${o.db.pool!.waiting} yêu cầu đang chờ kết nối CSDL (hồ kết nối đầy)`);
  const loop = o.samples.at(-1)?.loopP99Ms ?? 0;
  if (loop > 100) notes.push(`vòng lặp Node trễ ${ms(loop)} (máy chủ bận)`);
  if (o.db.pingMs > 100) notes.push(`CSDL phản hồi chậm (${ms(o.db.pingMs)})`);
  const tone = problems.length ? 'fail' : notes.length ? 'warn' : 'ok';
  return { tone, lines: [...problems, ...notes] } as const;
}

export function OverviewTab({ window, every, onOpenChecks, onOpenStaff }: Props) {
  const overview = useOverview(window, every);
  const checks = useChecks(every ? 30_000 : 0);
  const staff = useStaff(every);
  const o = overview.data;
  if (overview.isError) return <Alert type="error" showIcon message="Không lấy được số đo" description={overview.error.message} />;
  if (!o) return <Spin />;
  const failed = (checks.data ?? []).filter((c) => c.status === 'fail').length;
  const warned = (checks.data ?? []).filter((c) => c.status === 'warn').length;
  const staffProblems = (staff.data?.problems ?? []).filter((p) => p.kind === 'error' || p.kind === 'check' || p.kind === 'offline').length;
  const v = verdict(o, failed, staffProblems);
  const t = TONE[v.tone];
  const labels = o.series.map((b) => clock(b.at).slice(0, 5));
  const sampleLabels = o.samples.map((s) => clock(s.at));
  const perMinute = o.last1m.count;
  const users = o.window.users;

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ background: t.bg, border: `1px solid ${t.color}`, borderRadius: 6, padding: '8px 12px' }}>
        <strong style={{ color: t.color }}>{t.icon} {v.tone === 'ok' ? 'Hệ thống đang hoạt động tốt' : v.tone === 'warn' ? 'Hệ thống chạy được nhưng cần chú ý' : 'Hệ thống có vấn đề'}</strong>
        {v.lines.length > 0 && <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>{v.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
        <div style={{ color: 'var(--fl-muted)', fontSize: 11, marginTop: 4 }}>
          Chạy {uptime(o.uptimeSec)} (từ {new Date(o.startedAt).toLocaleString('vi-VN', { hour12: false })}) · Node {o.node} · môi trường {o.env} · số liệu nằm trong bộ nhớ, khởi động lại máy chủ thì xóa
        </div>
      </div>

      <Tiles>
        <Tile label="Yêu cầu trong khoảng" value={fmtNumber(o.window.count)} hint={`${fmtNumber(perMinute)} trong phút qua`} />
        <Tile label="Người dùng hoạt động" value={users} hint={<a onClick={onOpenStaff}>đang xử lý {o.inflight}, cao nhất {o.peakInflight} · xem từng người</a>} />
        <Tile label="Lỗi hệ thống (5xx)" value={o.window.err5} tone={o.window.err5 ? 'fail' : 'ok'} hint="lỗi của phần mềm" />
        <Tile label="Lỗi người dùng (4xx)" value={o.window.err4} tone={o.window.err4 > 10 ? 'warn' : undefined} hint="sai dữ liệu, thiếu quyền, trùng số..." />
        <Tile label="Thời gian trung bình" value={ms(o.window.avgMs)} hint={`p50 ${ms(o.window.p50Ms)}`} />
        <Tile label="p95 (95% yêu cầu nhanh hơn)" value={ms(o.window.p95Ms)} tone={o.window.p95Ms > o.thresholds.slowRequestMs ? 'warn' : undefined} hint={`p99 ${ms(o.window.p99Ms)}, chậm nhất ${ms(o.window.maxMs)}`} />
        <Tile label="CSDL phản hồi" value={ms(o.db.pingMs)} tone={o.db.pingMs > 100 ? 'warn' : undefined} hint={`TB mỗi truy vấn ${ms(o.db.avgQueryMs)}`} />
        <Tile
          label="Kết nối CSDL"
          value={o.db.pool ? `${o.db.pool.total - o.db.pool.idle}/${o.db.pool.max}` : '—'}
          tone={(o.db.pool?.waiting ?? 0) > 0 ? 'warn' : undefined}
          hint={o.db.pool ? `${o.db.pool.waiting} đang chờ` : ''}
        />
        <Tile label="Truy vấn chậm" value={fmtNumber(o.db.slowQueries)} hint={`từ ${o.thresholds.slowQueryMs} ms, trên ${fmtNumber(o.db.queries)} truy vấn; ${fmtNumber(o.db.failedQueries)} bị CSDL từ chối (trùng số, vi phạm ràng buộc)`} />
        <Tile label="Bộ nhớ" value={`${o.memory.rssMb} MB`} hint={`heap ${o.memory.heapMb} MB`} />
        <Tile
          label="Đối soát số liệu"
          value={checks.data ? (failed ? `${failed} lệch` : 'Khớp') : '…'}
          tone={checks.data ? (failed ? 'fail' : warned ? 'warn' : 'ok') : undefined}
          hint={<a onClick={onOpenChecks}>xem chi tiết</a>}
        />
      </Tiles>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 10 }}>
        <MiniChart
          title="Yêu cầu mỗi phút (60 phút qua)"
          labels={labels}
          series={[
            { name: 'Thành công', color: GREEN, values: o.series.map((b) => b.count - b.err4 - b.err5) },
            { name: 'Lỗi người dùng', color: AMBER, values: o.series.map((b) => b.err4) },
            { name: 'Lỗi hệ thống', color: RED, values: o.series.map((b) => b.err5) },
          ]}
          format={(n) => String(Math.round(n))}
        />
        <MiniChart
          title="Thời gian xử lý mỗi phút"
          labels={labels}
          unit=" ms"
          series={[
            { name: 'Trung bình', color: GREEN, kind: 'line', values: o.series.map((b) => (b.count ? b.sumMs / b.count : 0)) },
            { name: 'Thời gian truy vấn CSDL (cộng dồn)', color: BLUE, kind: 'line', values: o.series.map((b) => (b.count ? b.dbMs / b.count : 0)) },
            { name: 'Chậm nhất', color: AMBER, kind: 'line', values: o.series.map((b) => b.maxMs) },
          ]}
          format={(n) => String(Math.round(n))}
        />
        <MiniChart title="Độ trễ vòng lặp Node (máy chủ bận thì tăng)" labels={sampleLabels} unit=" ms" series={[{ name: 'p99', color: AMBER, kind: 'line', values: o.samples.map((s) => s.loopP99Ms) }, { name: 'Trung bình', color: GREEN, kind: 'line', values: o.samples.map((s) => s.loopMeanMs) }]} />
        <MiniChart title="Bộ nhớ và CPU của máy chủ ứng dụng" labels={sampleLabels} series={[{ name: 'RSS (MB)', color: BLUE, kind: 'line', values: o.samples.map((s) => s.rssMb) }, { name: 'CPU (%)', color: GREEN, kind: 'line', values: o.samples.map((s) => s.cpuPct) }]} />
      </div>
    </div>
  );
}
