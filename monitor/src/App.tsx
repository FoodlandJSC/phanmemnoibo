import { useState } from 'react';
import { App as AntdApp, Button, Segmented, Tabs, Tag } from 'antd';
import { ChecksTab } from './components/ChecksTab';
import { DatabaseTab } from './components/DatabaseTab';
import { OverviewTab } from './components/OverviewTab';
import { PerformanceTab } from './components/PerformanceTab';
import { RequestsTab } from './components/RequestsTab';
import { RobotTab } from './components/RobotTab';
import { StaffTab } from './components/StaffTab';
import { useOverview, useResetMonitor, useTarget } from './hooks';

const WINDOWS = [{ label: '5 phút', value: '5m' }, { label: '15 phút', value: '15m' }, { label: '1 giờ', value: '1h' }];

/** Công cụ giám sát riêng: xem phần mềm đang chạy gì, lỗi ở đâu, chậm ở đâu, số liệu đã khớp chưa. */
export function App() {
  const { message, modal } = AntdApp.useApp();
  const [tab, setTab] = useState('overview');
  const [window, setWindow] = useState('15m');
  const [auto, setAuto] = useState(true);
  const reset = useResetMonitor();
  const target = useTarget();
  const every = auto ? 5000 : 0;
  const live = useOverview(window, every);

  const clear = () =>
    modal.confirm({
      title: 'Xóa số liệu đã gom?',
      content: 'Thống kê yêu cầu, truy vấn chậm và biểu đồ trở về 0. Dữ liệu nghiệp vụ không bị ảnh hưởng. Thường làm trước khi chạy kiểm tải để số liệu sạch.',
      okText: 'Xóa số liệu',
      cancelText: 'Không',
      onOk: async () => {
        try {
          await reset.mutateAsync();
          message.success('Đã xóa số liệu giám sát.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });

  const items = [
    { key: 'overview', label: 'Tổng quan', children: <OverviewTab window={window} every={every} onOpenChecks={() => setTab('checks')} onOpenStaff={() => setTab('staff')} /> },
    { key: 'staff', label: 'Người dùng & thiết bị', children: <StaffTab window={window} every={every && 3000} /> },
    { key: 'requests', label: 'Yêu cầu', children: <RequestsTab every={every} /> },
    { key: 'performance', label: 'Hiệu năng', children: <PerformanceTab window={window} every={every} /> },
    { key: 'database', label: 'Cơ sở dữ liệu', children: <DatabaseTab every={every} /> },
    { key: 'checks', label: 'Đối soát số liệu', children: <ChecksTab /> },
    { key: 'robot', label: 'Robot kiểm thử', children: <RobotTab every={every} /> },
  ];

  return (
    <div className="shell">
      <header className="topbar">
        <h1>Foodland Monitor</h1>
        <span className="muted">Đang theo dõi {target.data?.target ?? '…'}</span>
        <Tag color={live.isError ? 'error' : live.data ? 'success' : 'default'}>{live.isError ? '✘ Mất kết nối' : live.data ? '✔ Đang kết nối' : 'Đang nối'}</Tag>
        <span className="spacer" />
        <span className="muted">Khoảng thống kê</span>
        <Segmented size="small" value={window} onChange={(v) => setWindow(String(v))} options={WINDOWS} />
        <Segmented size="small" value={auto ? 'on' : 'off'} onChange={(v) => setAuto(v === 'on')} options={[{ label: 'Tự cập nhật 5 giây', value: 'on' }, { label: 'Tạm dừng', value: 'off' }]} />
        <Button size="small" onClick={clear}>Xóa số liệu</Button>
      </header>
      <main className="content">
        <Tabs activeKey={tab} onChange={setTab} destroyInactiveTabPane items={items.map((i) => ({ key: i.key, label: i.label, children: <div className="tab-body">{i.children}</div> }))} />
      </main>
    </div>
  );
}
