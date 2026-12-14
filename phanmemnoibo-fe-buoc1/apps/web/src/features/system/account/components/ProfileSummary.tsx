import { useRef, type ChangeEvent } from 'react';
import { CameraOutlined, MailOutlined, PhoneOutlined } from '@ant-design/icons';
import { profileName, type UserProfile } from '@foodland/shared';
import { Button, Tag, useAppApi } from '@/shared/ui';
import { useSaveAvatar } from '../hooks/useAccount';
import { Avatar } from './parts';

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/** Thẻ nhận diện ở đầu trang; đổi ảnh đại diện ngay tại đây. */
export function ProfileSummary({ profile }: { profile: UserProfile }) {
  const { message } = useAppApi();
  const saveAvatar = useSaveAvatar();
  const fileInput = useRef<HTMLInputElement>(null);

  const save = (avatar: string) =>
    saveAvatar.mutate(avatar, {
      onSuccess: () => void message.success(avatar ? 'Đã đổi ảnh đại diện.' : 'Đã gỡ ảnh đại diện.'),
      onError: (error) => void message.error(error.message),
    });

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return void message.error('Chỉ chọn được file ảnh.');
    if (file.size > MAX_AVATAR_BYTES) return void message.error('Ảnh đại diện tối đa 2 MB.');
    const reader = new FileReader();
    reader.onload = () => save(String(reader.result));
    reader.readAsDataURL(file);
  };

  return (
    <div className="account-head">
      <button type="button" className="account-avatar-pick" title="Đổi ảnh đại diện" onClick={() => fileInput.current?.click()}>
        <Avatar src={profile.avatar} name={profile.firstName} />
        <CameraOutlined className="account-camera" />
      </button>
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={pick} />
      <div className="account-head-name">
        <h2>
          {profileName(profile)} <Tag color="green">{profile.roleName}</Tag>
        </h2>
        <p>
          {profile.jobTitle} · Mã người dùng {profile.userCode}
          {profile.avatar && (
            <Button type="link" size="small" onClick={() => save('')}>
              Gỡ ảnh
            </Button>
          )}
        </p>
      </div>
      <ul>
        <li title="Email đăng nhập">
          <MailOutlined /> {profile.email}
        </li>
        <li title="Số điện thoại chính">
          <PhoneOutlined /> {profile.phone}
        </li>
      </ul>
    </div>
  );
}
