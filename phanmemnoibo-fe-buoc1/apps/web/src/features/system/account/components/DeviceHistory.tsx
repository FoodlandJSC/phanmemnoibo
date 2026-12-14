import { useState, type Key } from 'react';
import { LogoutOutlined } from '@ant-design/icons';
import type { LoginDevice } from '@foodland/shared';
import { Button, Table, useAppApi } from '@/shared/ui';
import { useLoginDevices, useLogoutDevices } from '../hooks/useAccount';
import { HistoryHeader, pagination, useLogQuery } from './logFilter';
import { DEVICE_COLUMNS } from './logParts';
import { Card } from './parts';

export function DeviceHistory({ onBack }: { onBack: () => void }) {
  const { message, modal } = useAppApi();
  const [selected, setSelected] = useState<Key[]>([]);
  // Bỏ chọn khi đổi bộ lọc để không đăng xuất nhầm dòng đang bị ẩn.
  const { query, setPage, setFilter } = useLogQuery(() => setSelected([]));
  const { data, isLoading } = useLoginDevices(query);
  const logout = useLogoutDevices();

  const confirmLogout = () =>
    modal.confirm({
      title: `Đăng xuất ${selected.length} thiết bị đã chọn?`,
      content: 'Các thiết bị này phải đăng nhập lại.',
      okText: 'Đăng xuất',
      cancelText: 'Hủy',
      onOk: async () => {
        await logout.mutateAsync(selected.map(String));
        setSelected([]);
        setPage(1);
        void message.success('Đã đăng xuất thiết bị.');
      },
    });

  return (
    <>
      <HistoryHeader
        title="Thiết bị đã đăng nhập"
        placeholder="Tìm theo thiết bị, IP"
        onBack={onBack}
        onFilter={setFilter}
        actions={
          <Button danger icon={<LogoutOutlined />} disabled={selected.length === 0} onClick={confirmLogout}>
            Đăng xuất{selected.length > 0 && ` (${selected.length})`}
          </Button>
        }
      />
      <Card>
        <Table<LoginDevice>
          size="small"
          rowKey="id"
          loading={isLoading}
          columns={DEVICE_COLUMNS}
          dataSource={data?.items}
          rowSelection={{
            selectedRowKeys: selected,
            preserveSelectedRowKeys: true,
            onChange: setSelected,
            getCheckboxProps: (device) => ({ disabled: device.current }),
          }}
          pagination={pagination(query, data?.total ?? 0, setPage)}
        />
      </Card>
    </>
  );
}
