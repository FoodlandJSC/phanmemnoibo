import { useState, type ReactNode } from 'react';
import { CheckSquareOutlined, DeleteOutlined, FileExcelOutlined, HistoryOutlined, PlusOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { useAppApi, type ToolbarAction } from '@/shared/ui';
import type { BalanceScope } from '../config/transfer';
import { CarryModal, CheckModal, ImportModal } from './BalanceTransfer';

interface Options {
  /** Tab đang mở: quyết định cột của file nhập khẩu và các dòng được cập nhật. */
  scope: BalanceScope;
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
export function useBalanceActions({ scope, onEnter, canEnter = true, onDelete, deleteTarget, onReload, withCheck, extra = [] }: Options): { actions: ToolbarAction[]; dialogs: ReactNode } {
  const { message, modal } = useAppApi();
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const [dialog, setDialog] = useState<'import' | 'carry' | 'check' | null>(null);
  const close = () => setDialog(null);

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

  const actions: ToolbarAction[] = [
    { key: 'enter', label: 'Nhập số dư', icon: <PlusOutlined />, disabled: !canEnter, onClick: onEnter },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: !deleteTarget, onClick: handleDelete },
    { key: 'import', label: 'Nhập khẩu từ Excel', icon: <FileExcelOutlined />, onClick: () => setDialog('import') },
    { key: 'carry', label: 'Cập nhật từ DL năm trước', icon: <HistoryOutlined />, onClick: () => setDialog('carry') },
    ...(withCheck ? [{ key: 'check', label: 'Kiểm tra công nợ HĐ, tồn kho VTHH', icon: <CheckSquareOutlined />, onClick: () => setDialog('check') }] : []),
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, onClick: onReload },
    ...extra,
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
  ];
  const dialogs = (
    <>
      {dialog === 'import' && <ImportModal scope={scope} onClose={close} />}
      {dialog === 'carry' && <CarryModal scope={scope} onClose={close} />}
      {dialog === 'check' && <CheckModal onClose={close} />}
    </>
  );
  return { actions, dialogs };
}
