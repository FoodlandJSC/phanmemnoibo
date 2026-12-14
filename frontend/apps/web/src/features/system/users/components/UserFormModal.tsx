import { isStrongPassword, PASSWORD_RULE, USER_STATUS_LABELS, type AppUser, type AppUserInput, type UserStatus } from '@foodland/shared';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useRoles } from '@/features/system/roles';
import { CatalogFormModal, type CatalogFormMode } from '@/shared/catalog';
import { Form, Input, Radio, Select } from '@/shared/ui';
import { useSaveUser } from '../hooks/useUsers';

// Không dùng 0 "Chưa kích hoạt": ADMIN tạo và đặt mật khẩu luôn, không có bước kích hoạt.
const STATUS_OPTIONS = ([1, 2] as UserStatus[]).map((value) => ({ value, label: USER_STATUS_LABELS[value] }));

const EMPTY: AppUserInput = {
  userCode: '',
  lastName: '',
  firstName: '',
  email: '',
  phone: '',
  jobTitle: '',
  roleCode: '',
  employeeId: null,
  status: 1,
  password: '',
};

export function UserFormModal({ mode, source, onClose }: { mode: CatalogFormMode; source?: AppUser; onClose: () => void }) {
  const roles = useRoles();
  const save = useSaveUser();

  const initialValues = (current: CatalogFormMode): AppUserInput => {
    if (current !== 'edit' || !source) return { ...EMPTY };
    const input: AppUserInput & { id?: string } = { ...source, password: '', status: source.status === 1 ? 1 : 2 };
    delete input.id;
    return input;
  };

  return (
    <CatalogFormModal<AppUserInput>
      noun="Người dùng"
      width={680}
      layout="vertical"
      mode={mode}
      initialValues={initialValues}
      onClose={onClose}
      onSave={(values, current) =>
        save.mutateAsync({
          id: current === 'edit' ? source?.id : undefined,
          input: { ...values, employeeId: values.employeeId ?? null, password: values.password || undefined },
        })
      }
    >
      <div className="form-section">Thông tin người dùng</div>
      <div className="form-two-cols">
        <Form.Item name="lastName" label="Họ và đệm">
          <Input />
        </Form.Item>
        <Form.Item name="firstName" label="Tên" rules={[{ required: true, whitespace: true, message: 'Nhập tên.' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="userCode" label="Mã người dùng" rules={[{ required: true, whitespace: true, message: 'Nhập mã người dùng.' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="employeeId" label="Nhân viên liên kết">
          <EmployeeSelect />
        </Form.Item>
        <Form.Item name="jobTitle" label="Chức danh">
          <Input />
        </Form.Item>
        <Form.Item name="phone" label="Điện thoại">
          <Input />
        </Form.Item>
      </div>

      <div className="form-section">Đăng nhập và phân quyền</div>
      <div className="form-two-cols">
        <Form.Item
          name="email"
          label="Email đăng nhập"
          rules={[
            { required: true, message: 'Nhập email.' },
            { type: 'email', message: 'Email không hợp lệ.' },
          ]}
        >
          <Input autoComplete="off" />
        </Form.Item>
        <Form.Item
          name="password"
          label={mode === 'edit' ? 'Mật khẩu mới' : 'Mật khẩu'}
          rules={[
            { required: mode !== 'edit', message: 'Đặt mật khẩu.' },
            { validator: (_, value: string) => (!value || isStrongPassword(value) ? Promise.resolve() : Promise.reject(new Error(PASSWORD_RULE))) },
          ]}
        >
          <Input.Password autoComplete="new-password" placeholder={mode === 'edit' ? 'Để trống nếu không đổi' : 'Từ 8 ký tự: số, chữ hoa, chữ thường'} />
        </Form.Item>
        {/* Chuỗi rỗng thì ô chọn không hiện gợi ý, nên đổi thành undefined. */}
        <Form.Item name="roleCode" label="Vai trò" rules={[{ required: true, message: 'Chọn vai trò.' }]} getValueProps={(value: string) => ({ value: value || undefined })}>
          <Select placeholder="Chọn vai trò" options={roles.data?.map((r) => ({ value: r.code, label: r.name }))} />
        </Form.Item>
        <Form.Item name="status" label="Trạng thái">
          <Radio.Group options={STATUS_OPTIONS} />
        </Form.Item>
      </div>
    </CatalogFormModal>
  );
}
