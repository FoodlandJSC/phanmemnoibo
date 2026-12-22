import type { MonitorCheck } from '../types';
import { Alert, Button, Spin } from 'antd';
import { useChecks } from '../hooks';
import { toneOf } from './format';

/** Đối soát số liệu: các phép kiểm tra chéo giữa chứng từ, kho, sổ cái. Chạy lại mỗi lần mở tab hoặc bấm nút. */
export function ChecksTab() {
  const checks = useChecks(0);
  const list = checks.data;
  if (checks.isError) return <Alert type="error" showIcon message={checks.error.message} action={<Button onClick={() => checks.refetch()}>Thử lại</Button>} />;
  if (!list) return <Spin />;
  const groups = [...new Set(list.map((c) => c.group))];
  const bad = list.filter((c) => c.status === 'fail').length;
  const warn = list.filter((c) => c.status === 'warn').length;

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <strong>{bad ? `${bad} phép đối soát lệch` : warn ? `Khớp, ${warn} điểm cần xem` : 'Mọi số liệu đều khớp'}</strong>
        <Button onClick={() => checks.refetch()} loading={checks.isFetching}>Chạy lại</Button>
        <span style={{ color: 'var(--fl-muted)', fontSize: 12 }}>Đối soát chạy trên toàn bộ dữ liệu, không phụ thuộc kỳ đang xem.</span>
      </div>
      {groups.map((g) => (
        <div key={g}>
          <div style={{ fontWeight: 600, margin: '4px 0' }}>{g}</div>
          <div style={{ display: 'grid', gap: 6 }}>
            {list.filter((c) => c.group === g).map((c) => <CheckRow key={c.id} check={c} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

function CheckRow({ check }: { check: MonitorCheck }) {
  const t = toneOf(check.status);
  const cols = check.sample[0] ? Object.keys(check.sample[0]) : [];
  return (
    <div style={{ background: '#fff', border: `1px solid ${check.status === 'ok' || check.status === 'info' ? 'var(--fl-border)' : t.color}`, borderRadius: 6, padding: '6px 10px' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
        <span style={{ color: t.color, fontWeight: 700, width: 18 }} aria-label={t.label}>{t.icon}</span>
        <strong style={{ fontSize: 12 }}>{check.title}</strong>
        <span style={{ marginLeft: 'auto', color: 'var(--fl-muted)', fontSize: 11 }}>{check.ms} ms</span>
      </div>
      <div style={{ marginLeft: 26, fontSize: 12 }}>{check.summary}</div>
      <div style={{ marginLeft: 26, fontSize: 11, color: 'var(--fl-muted)' }}>{check.question}</div>
      {cols.length > 0 && (
        <table style={{ marginLeft: 26, marginTop: 4, fontSize: 11, borderCollapse: 'collapse' }}>
          <thead><tr>{cols.map((c) => <th key={c} style={{ textAlign: 'left', padding: '1px 10px 1px 0', color: 'var(--fl-muted)' }}>{c}</th>)}</tr></thead>
          <tbody>{check.sample.map((row, i) => <tr key={i}>{cols.map((c) => <td key={c} style={{ padding: '1px 10px 1px 0' }}>{String(row[c] ?? '')}</td>)}</tr>)}</tbody>
        </table>
      )}
    </div>
  );
}
