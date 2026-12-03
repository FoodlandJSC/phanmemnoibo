import { useCallback } from 'react';
import { useAppApi } from '@/shared/ui';

/** Hỏi lại trước khi ngừng theo dõi hoặc theo dõi lại một mục danh mục. */
export function useConfirmToggleActive() {
  const { message, modal } = useAppApi();
  return useCallback(
    (name: string, isActive: boolean, save: () => Promise<unknown>) => {
      const action = isActive ? 'ngừng theo dõi' : 'theo dõi lại';
      modal.confirm({
        title: isActive ? 'Ngừng theo dõi' : 'Theo dõi lại',
        content: `Bạn có muốn ${action} "${name}" không?`,
        okText: 'Đồng ý',
        cancelText: 'Không',
        onOk: async () => {
          try {
            await save();
            message.success(`Đã ${action}.`);
          } catch (error) {
            message.error(error instanceof Error ? error.message : 'Không lưu được.');
          }
        },
      });
    },
    [message, modal],
  );
}
