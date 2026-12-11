import { CheckSquareOutlined, DeleteOutlined, FileExcelOutlined, HistoryOutlined, PlusOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { useAppApi, type ToolbarAction } from '@/shared/ui';

interface Options {
  onEnter: () => void;
  canEnter?: boolean;
  onDelete: () => Promise<unknown>;
  /** Mô tả dòng sẽ xóa; bỏ trống là chưa chọn được dòng nào. */
  deleteTarget?: string;
  onReload: () => void;
  /** Thêm nút "Kiểm tra công nợ HĐ, tồn kho VTHH". */
  withCheck?: boolean;
  /** Nút đặt trước "Giúp". */
  extra?: ToolbarAction[];
}

/** Thanh công cụ chung của các tab số dư, theo ảnh MISA. */
export function useBalanceActions({ onEnter, canEnter = true, onDelete, deleteTarget, onReload, withCheck, extra = [] }: Options): ToolbarAction[] {
  const { message, modal } = useAppApi();
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');

  const handleDelete = () =>
    modal.confirm({
      title: 'Xóa số dư',
      content: `Bạn có chắc muốn xóa số dư của ${deleteTarget} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await onDelete();
          message.success('Đã xóa số dư.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });

  return [
    { key: 'enter', label: 'Nhập số dư', icon: <PlusOutlined />, disabled: !canEnter, onClick: onEnter },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: !deleteTarget, onClick: handleDelete },
    { key: 'import', label: 'Nhập khẩu từ Excel', icon: <FileExcelOutlined />, onClick: notReady },
    { key: 'carry', label: 'Cập nhật từ DL năm trước', icon: <HistoryOutlined />, onClick: notReady },
    ...(withCheck ? [{ key: 'check', label: 'Kiểm tra công nợ HĐ, tồn kho VTHH', icon: <CheckSquareOutlined />, onClick: notReady }] : []),
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, onClick: onReload },
    ...extra,
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];
}
