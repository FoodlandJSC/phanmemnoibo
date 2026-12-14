import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  AuditOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  PaperClipOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { ToolbarAction } from '@/shared/ui';

export interface VoucherActionOptions {
  readOnly: boolean;
  hasRecord: boolean;
  saving: boolean;
  /** Vị trí của chứng từ trong danh sách đang xem (để Trước/Sau), -1 nếu không có. */
  index: number;
  ids: string[];
  onNavigate: (id: string) => void;
  onAdd: () => void;
  onEdit: () => void;
  onSave: () => void;
  onDelete: () => void;
  onUndo: () => void;
  onReload: () => void;
  onClose: () => void;
  notReady: () => void;
  /** Nút riêng của từng chứng từ, đặt trước "Nạp". */
  extra?: ToolbarAction[];
}

/** Thanh công cụ chung của các chứng từ CCDC (Trước, Sau, Thêm, Sửa, Cất, Xóa, Hoãn, Ghi sổ...). */
export function voucherActions(o: VoucherActionOptions): ToolbarAction[] {
  return [
    { key: 'prev', label: 'Trước', icon: <ArrowLeftOutlined />, disabled: !o.readOnly || o.index <= 0, onClick: () => o.onNavigate(o.ids[o.index - 1]!) },
    { key: 'next', label: 'Sau', icon: <ArrowRightOutlined />, disabled: !o.readOnly || o.index < 0 || o.index >= o.ids.length - 1, onClick: () => o.onNavigate(o.ids[o.index + 1]!) },
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, disabled: !o.readOnly, onClick: o.onAdd },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: !o.readOnly || !o.hasRecord, onClick: o.onEdit },
    { key: 'save', label: 'Cất', icon: <SaveOutlined />, disabled: o.readOnly || o.saving, onClick: o.onSave },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, disabled: !o.readOnly || !o.hasRecord, onClick: o.onDelete },
    { key: 'undo', label: 'Hoãn', icon: <UndoOutlined />, disabled: o.readOnly, onClick: o.onUndo },
    { key: 'post', label: 'Ghi sổ', icon: <AuditOutlined />, disabled: !o.readOnly, onClick: o.notReady },
    ...(o.extra ?? []),
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: !o.readOnly, onClick: o.onReload },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, onClick: o.notReady },
    { key: 'attach', label: 'Đính kèm', icon: <PaperClipOutlined />, onClick: o.notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: o.notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: o.onClose },
  ];
}
