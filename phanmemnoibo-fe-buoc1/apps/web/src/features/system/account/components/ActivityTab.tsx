import { useState } from 'react';
import { RightOutlined } from '@ant-design/icons';
import type { ActivityEntry, LoginDevice } from '@foodland/shared';
import { Button, Table } from '@/shared/ui';
import { useActivities, useLoginDevices } from '../hooks/useAccount';
import { ActivityHistory } from './ActivityHistory';
import { DeviceHistory } from './DeviceHistory';
import { firstPage } from './logFilter';
import { ACTIVITY_COLUMNS, DEVICE_COLUMNS } from './logParts';
import { Card } from './parts';

const RECENT_DEVICES = firstPage(3);
const RECENT_ACTIVITIES = firstPage(5);

/** Chỉ hiện vài dòng mới nhất; toàn bộ nằm sau nút "Xem tất cả". */
export function ActivityTab() {
  const [view, setView] = useState<'overview' | 'devices' | 'activities'>('overview');
  const devices = useLoginDevices(RECENT_DEVICES);
  const activities = useActivities(RECENT_ACTIVITIES);
  const back = () => setView('overview');

  if (view === 'devices') return <DeviceHistory onBack={back} />;
  if (view === 'activities') return <ActivityHistory onBack={back} />;

  const seeAll = (target: 'devices' | 'activities', total = 0) => (
    <Button type="link" size="small" onClick={() => setView(target)}>
      Xem tất cả ({total}) <RightOutlined />
    </Button>
  );

  return (
    <>
      <Card title="Thiết bị đã đăng nhập" action={seeAll('devices', devices.data?.total)}>
        <Table<LoginDevice> size="small" rowKey="id" loading={devices.isLoading} columns={DEVICE_COLUMNS} dataSource={devices.data?.items} pagination={false} />
      </Card>

      <Card title="Nhật ký hoạt động" action={seeAll('activities', activities.data?.total)}>
        <Table<ActivityEntry> size="small" rowKey="id" loading={activities.isLoading} columns={ACTIVITY_COLUMNS} dataSource={activities.data?.items} pagination={false} />
      </Card>
    </>
  );
}
