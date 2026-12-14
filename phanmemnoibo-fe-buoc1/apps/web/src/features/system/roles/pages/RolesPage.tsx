import { useRef, useState } from 'react';
import { PlusOutlined } from '@ant-design/icons';
import { Button, Spin, useAppApi } from '@/shared/ui';
import { NewRoleModal } from '../components/NewRoleModal';
import { RoleEditor } from '../components/RoleEditor';
import { useRoles } from '../hooks/useRoles';

/** Vai trò và quyền. `userCounts` do trang người dùng cung cấp để không phụ thuộc ngược. */
export function RolesPage({ userCounts }: { userCounts: Record<string, number> }) {
  const { modal } = useAppApi();
  const { data: roles } = useRoles();
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const dirty = useRef(false);

  if (!roles) return <Spin />;
  const role = roles.find((r) => r.code === selected) ?? roles[0];

  /** Đang sửa dở mà chuyển vai trò thì hỏi trước. */
  const leave = (go: () => void) => {
    if (!dirty.current) return go();
    modal.confirm({
      title: 'Bỏ các thay đổi chưa lưu?',
      okText: 'Bỏ thay đổi',
      cancelText: 'Ở lại',
      onOk: () => {
        dirty.current = false;
        go();
      },
    });
  };

  return (
    <div className="page">
      <h1 className="page-title">Vai trò và quyền</h1>
      <div className="role-layout">
        <nav className="role-list">
          {roles.map((r) => (
            <button type="button" key={r.code} className={r.code === role.code ? 'active' : ''} onClick={() => leave(() => setSelected(r.code))}>
              <span>{r.name}</span>
              <small>{userCounts[r.code] ?? 0}</small>
            </button>
          ))}
          <Button type="dashed" icon={<PlusOutlined />} onClick={() => leave(() => setAdding(true))}>
            Thêm vai trò
          </Button>
        </nav>
        <RoleEditor
          key={role.code}
          role={role}
          userCount={userCounts[role.code] ?? 0}
          onDirtyChange={(value) => {
            dirty.current = value;
          }}
          onRemoved={() => setSelected(null)}
        />
      </div>
      {adding && (
        <NewRoleModal
          roles={roles}
          from={role}
          onClose={() => setAdding(false)}
          onCreated={(created) => {
            setAdding(false);
            setSelected(created.code);
          }}
        />
      )}
    </div>
  );
}
