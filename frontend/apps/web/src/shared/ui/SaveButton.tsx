import type { ComponentProps } from 'react';
import { Button } from 'antd';
import { useReadOnly } from '@/shared/auth/access';

/** Nút ghi dữ liệu: không hiện khi người dùng chỉ được xem. */
export function SaveButton(props: ComponentProps<typeof Button>) {
  return useReadOnly() ? null : <Button {...props} />;
}
