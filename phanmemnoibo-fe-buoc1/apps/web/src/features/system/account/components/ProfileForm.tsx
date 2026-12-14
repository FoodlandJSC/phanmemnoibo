import { useState } from 'react';
import { PROFILE_GENDER_LABELS, type ProfileGender, type ProfileInput, type UserProfile } from '@foodland/shared';
import type { Dayjs } from 'dayjs';
import dayjs from '@/shared/lib/dayjs';
import { DISPLAY_DATE, ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Form, Input, Radio, useAppApi } from '@/shared/ui';
import { useSaveProfile } from '../hooks/useAccount';
import { Card } from './parts';
import { PHONE_PATTERN } from './rules';

const GENDER_OPTIONS = (Object.keys(PROFILE_GENDER_LABELS) as ProfileGender[]).map((value) => ({
  value,
  label: PROFILE_GENDER_LABELS[value],
}));

type Values = Omit<ProfileInput, 'birthDate'> & { birthDate: Dayjs | null };

const toValues = (p: ProfileInput): Values => ({
  lastName: p.lastName,
  firstName: p.firstName,
  birthDate: p.birthDate ? dayjs(p.birthDate) : null,
  gender: p.gender,
  otherPhone: p.otherPhone,
  otherEmail: p.otherEmail,
  address: p.address,
  postalCode: p.postalCode,
});

const toInput = (v: Values): ProfileInput => ({
  lastName: v.lastName?.trim() ?? '',
  firstName: v.firstName.trim(),
  birthDate: v.birthDate ? v.birthDate.format(ISO_DATE) : null,
  gender: v.gender,
  otherPhone: v.otherPhone?.trim() ?? '',
  otherEmail: v.otherEmail?.trim() ?? '',
  address: v.address?.trim() ?? '',
  postalCode: v.postalCode?.trim() ?? '',
});

/** Sửa trực tiếp hồ sơ; nút Lưu chỉ bật khi có thay đổi. */
export function ProfileForm({ profile }: { profile: UserProfile }) {
  const { message } = useAppApi();
  const save = useSaveProfile();
  const [form] = Form.useForm<Values>();
  const [dirty, setDirty] = useState(false);

  const reset = () => {
    form.resetFields();
    setDirty(false);
  };

  const submit = (values: Values) => {
    const input = toInput(values);
    save.mutate(input, {
      onSuccess: () => {
        form.setFieldsValue(toValues(input));
        setDirty(false);
        void message.success('Đã lưu hồ sơ.');
      },
      onError: (error) => void message.error(error.message),
    });
  };

  return (
    <Form<Values> form={form} layout="vertical" initialValues={toValues(profile)} onValuesChange={() => setDirty(true)} onFinish={submit}>
      <Card title="Thông tin cơ bản">
        <div className="account-grid">
          <Form.Item name="lastName" label="Họ và đệm">
            <Input />
          </Form.Item>
          <Form.Item name="firstName" label="Tên" rules={[{ required: true, whitespace: true, message: 'Tên không được để trống.' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="birthDate" label="Ngày sinh">
            <DatePicker format={DISPLAY_DATE} placeholder="dd/mm/yyyy" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="gender" label="Giới tính">
            <Radio.Group options={GENDER_OPTIONS} />
          </Form.Item>
        </div>
      </Card>

      <Card title="Liên hệ" note="Email đăng nhập và số điện thoại chính đổi ở tab Bảo mật.">
        <div className="account-grid">
          <Form.Item name="otherPhone" label="Số điện thoại khác" rules={[{ pattern: PHONE_PATTERN, message: 'Số điện thoại không hợp lệ.' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="otherEmail" label="Email khác" rules={[{ type: 'email', message: 'Email không hợp lệ.' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ">
            <Input />
          </Form.Item>
          <Form.Item name="postalCode" label="Mã bưu chính">
            <Input />
          </Form.Item>
        </div>
      </Card>

      <div className="account-actions">
        <Button onClick={reset} disabled={!dirty}>
          Hủy thay đổi
        </Button>
        <Button type="primary" htmlType="submit" disabled={!dirty} loading={save.isPending}>
          Lưu hồ sơ
        </Button>
      </div>
    </Form>
  );
}
