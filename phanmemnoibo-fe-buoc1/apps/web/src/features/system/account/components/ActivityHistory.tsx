import type { ActivityEntry } from '@foodland/shared';
import { Table } from '@/shared/ui';
import { useActivities } from '../hooks/useAccount';
import { HistoryHeader, pagination, useLogQuery } from './logFilter';
import { ACTIVITY_COLUMNS } from './logParts';
import { Card } from './parts';

export function ActivityHistory({ onBack }: { onBack: () => void }) {
  const { query, setPage, setFilter } = useLogQuery();
  const { data, isLoading } = useActivities(query);

  return (
    <>
      <HistoryHeader title="Nhật ký hoạt động" placeholder="Tìm theo hành động, thiết bị, IP" onBack={onBack} onFilter={setFilter} />
      <Card>
        <Table<ActivityEntry>
          size="small"
          rowKey="id"
          loading={isLoading}
          columns={ACTIVITY_COLUMNS}
          dataSource={data?.items}
          pagination={pagination(query, data?.total ?? 0, setPage)}
        />
      </Card>
    </>
  );
}
