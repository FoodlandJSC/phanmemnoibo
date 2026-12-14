import type { ComponentType } from 'react';
import { Modal } from 'antd';
import type { FunctionKey } from '@foodland/shared';
import { AccessScope, useCanEdit } from '@/shared/auth/access';
import { ReadOnlyArea } from './ReadOnlyArea';

/**
 * Gắn quyền cho một form: được sửa khi có "Toàn quyền" ở ít nhất một chức năng trong `need`.
 * Form thêm mới mà không có quyền (nút "+" thêm nhanh) thì chỉ báo, không mở form.
 */
export function withAccess<P extends object>(need: FunctionKey[] | ((props: P) => FunctionKey[]), Component: ComponentType<P>) {
  return function WithAccess(props: P) {
    const canEdit = useCanEdit();
    const readOnly = !canEdit(...(typeof need === 'function' ? need(props) : need));
    const { mode, onClose } = props as { mode?: string; onClose?: () => void };
    if (readOnly && (mode === 'create' || mode === 'copy')) {
      return (
        <Modal open title="Không có quyền" okText="Đóng" onOk={onClose} onCancel={onClose} cancelButtonProps={{ style: { display: 'none' } }}>
          Bạn không có quyền thêm mới ở mục này.
        </Modal>
      );
    }
    return (
      <AccessScope readOnly={readOnly}>
        <ReadOnlyArea>
          <Component {...props} />
        </ReadOnlyArea>
      </AccessScope>
    );
  };
}
