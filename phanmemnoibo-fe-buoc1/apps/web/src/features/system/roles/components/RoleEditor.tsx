import { useState } from 'react';
import { DeleteOutlined } from '@ant-design/icons';
import { ADMIN_ROLE, FUNCTION_GROUPS, LEVEL_LABELS, levelOf, type PermissionLevel, type Role } from '@foodland/shared';
import { Button, Checkbox, Input, Segmented, useAppApi } from '@/shared/ui';
import { useRemoveRole, useUpdateRole } from '../hooks/useRoles';

const OPTIONS = (Object.keys(LEVEL_LABELS) as PermissionLevel[]).map((value) => ({ value, label: LEVEL_LABELS[value] }));

interface Props {
  role: Role;
  userCount: number;
  onDirtyChange: (dirty: boolean) => void;
  onRemoved: () => void;
}

/** Bảng quyền của một vai trò; sửa xong bấm Lưu mới có hiệu lực. */
export function RoleEditor({ role, userCount, onDirtyChange, onRemoved }: Props) {
  const { message, modal } = useAppApi();
  const update = useUpdateRole();
  const remove = useRemoveRole();
  const [draft, setDraft] = useState(role);
  const [dirty, setDirty] = useState(false);
  const locked = role.code === ADMIN_ROLE;

  const markDirty = (next: boolean) => {
    setDirty(next);
    onDirtyChange(next);
  };
  const change = (patch: Partial<Role>) => {
    setDraft((d) => ({ ...d, ...patch }));
    markDirty(true);
  };

  const save = () =>
    update.mutate(draft, {
      onSuccess: () => {
        markDirty(false);
        void message.success('Đã lưu quyền.');
      },
      onError: (error) => void message.error(error.message),
    });

  const confirmRemove = () =>
    modal.confirm({
      title: `Xóa vai trò "${role.name}"?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: () =>
        remove.mutateAsync(role.code).then(onRemoved, (error: Error) => void message.error(error.message)),
    });

  return (
    <section className="role-editor">
      <header className="role-head">
        <Input aria-label="Tên vai trò" value={draft.name} disabled={locked} onChange={(e) => change({ name: e.target.value })} />
        <span>{userCount} người dùng</span>
        <div className="toolbar-spacer" />
        {!locked && (
          <Button danger icon={<DeleteOutlined />} onClick={confirmRemove}>
            Xóa vai trò
          </Button>
        )}
      </header>
      {locked && <p className="role-locked">Quản trị luôn toàn quyền, gồm cả quản lý người dùng và vai trò, nên không sửa được.</p>}

      <div className="role-groups">
        {FUNCTION_GROUPS.map((group) => (
          <div className="role-group" key={group.label}>
            <h3>{group.label}</h3>
            {group.items.map((item) => (
              <div className="role-row" key={item.key} data-fn={item.key}>
                <span>{item.label}</span>
                <Segmented<PermissionLevel>
                  size="small"
                  disabled={locked}
                  options={OPTIONS}
                  value={levelOf(draft, item.key)}
                  onChange={(level) => change({ levels: { ...draft.levels, [item.key]: level } })}
                />
              </div>
            ))}
          </div>
        ))}
        <div className="role-group">
          <h3>Quyền riêng</h3>
          <Checkbox disabled={locked} checked={locked || draft.viewPersonal} onChange={(e) => change({ viewPersonal: e.target.checked })}>
            Xem lương, số CMND, ngày sinh của nhân viên
          </Checkbox>
          <Checkbox disabled={locked} checked={locked || draft.canPost} onChange={(e) => change({ canPost: e.target.checked })}>
            Ghi sổ và bỏ ghi sổ
          </Checkbox>
        </div>
      </div>

      {!locked && (
        <footer className="role-actions">
          <Button
            disabled={!dirty}
            onClick={() => {
              setDraft(role);
              markDirty(false);
            }}
          >
            Hủy thay đổi
          </Button>
          <Button type="primary" disabled={!dirty} loading={update.isPending} onClick={save}>
            Lưu quyền
          </Button>
        </footer>
      )}
    </section>
  );
}
