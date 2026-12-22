import {
  AndroidOutlined,
  AppleOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  DesktopOutlined,
  LockFilled,
  LogoutOutlined,
  SafetyCertificateFilled,
  WindowsOutlined,
} from '@ant-design/icons';
import {
  ACTIVITY_LABELS,
  type ActivityAction,
  type ActivityEntry,
  type DeviceInfo,
  type LoginDevice,
} from '@foodland/shared';
import dayjs from '@/shared/lib/dayjs';
import { Tag } from '@/shared/ui';

const ACTION_ICONS: Record<ActivityAction, JSX.Element> = {
  login: <CheckCircleFilled />,
  'login-failed': <CloseCircleFilled />,
  logout: <LogoutOutlined />,
  password: <LockFilled />,
  'two-factor-on': <SafetyCertificateFilled />,
  'two-factor-off': <SafetyCertificateFilled />,
};

function osIcon(os: string) {
  if (/windows/i.test(os)) return <WindowsOutlined />;
  if (/android/i.test(os)) return <AndroidOutlined />;
  if (/ios|mac|iphone/i.test(os)) return <AppleOutlined />;
  return <DesktopOutlined />;
}

export function TimeCell({ at }: { at: string }) {
  const time = dayjs(at);
  return (
    <div className="log-two-lines">
      <span>{time.format('DD/MM/YYYY')}</span>
      <small>{time.format('HH:mm:ss')}</small>
    </div>
  );
}

export function DeviceCell({ os, computer, current }: DeviceInfo & { current?: boolean }) {
  return (
    <div className="log-device">
      <span className="account-setting-icon">{osIcon(os)}</span>
      <div className="log-two-lines">
        <span>
          {os} {current && <Tag color="green">Đang dùng</Tag>}
        </span>
        <small>{computer}</small>
      </div>
    </div>
  );
}

const timeColumn = (dataIndex: string, title: string) => ({
  title,
  dataIndex,
  width: 120,
  render: (at: string) => <TimeCell at={at} />,
});
const ipColumn = { title: 'Địa chỉ IP', dataIndex: 'ip', width: 120 };

export const DEVICE_COLUMNS = [
  {
    title: 'Thiết bị',
    key: 'device',
    render: (_: unknown, row: LoginDevice) => <DeviceCell {...row} />,
  },
  timeColumn('lastLoginAt', 'Đăng nhập lúc'),
  ipColumn,
];

export const ACTIVITY_COLUMNS = [
  timeColumn('at', 'Thời gian'),
  {
    title: 'Hành động',
    dataIndex: 'action',
    render: (action: ActivityAction) => (
      <span className={`log-action log-${action}`}>
        {ACTION_ICONS[action]} {ACTIVITY_LABELS[action]}
      </span>
    ),
  },
  { title: 'Phần mềm', dataIndex: 'software', width: 100 },
  ipColumn,
  {
    title: 'Thiết bị',
    key: 'device',
    width: 190,
    render: (_: unknown, row: ActivityEntry) => <DeviceCell {...row} />,
  },
];
