import { RollbackOutlined } from '@ant-design/icons';
import { fmtNumber } from '@/shared/lib/format';
import { useAppApi, type ToolbarAction } from '@/shared/ui';
import { useAllocatedFrom, useUnallocate } from './useWaiting';

/** Nút "Bỏ phân bổ" trên phiếu nhập; chỉ sáng khi phiếu đã được phân bổ cho đơn chờ. */
export function useUnallocateAction(
  receiptNo: string | undefined,
  editing: boolean,
): ToolbarAction {
  const { message, modal } = useAppApi();
  const allocated = useAllocatedFrom(receiptNo);
  const unallocate = useUnallocate();
  const lines = allocated.data ?? [];

  const confirm = () => {
    modal.confirm({
      title: `Bỏ phân bổ phiếu ${receiptNo}`,
      width: 560,
      content: (
        <>
          <p>Các dòng sau trở lại "Chờ hàng về", chứng từ bán thành "Chưa xuất hàng":</p>
          <ul>
            {lines.map((line, index) => (
              <li key={index}>
                {line.voucherNo} · {line.customerName}: {line.itemCode} {fmtNumber(line.quantity)}{' '}
                {line.unit}
              </li>
            ))}
          </ul>
        </>
      ),
      okText: 'Bỏ phân bổ',
      cancelText: 'Không',
      onOk: async () => {
        try {
          await unallocate.mutateAsync(receiptNo!);
          message.success('Đã bỏ phân bổ.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không bỏ phân bổ được.');
        }
      },
    });
  };

  return {
    key: 'unallocate',
    label: 'Bỏ phân bổ',
    icon: <RollbackOutlined />,
    title: 'Trả các đơn đã lấy hàng chờ từ phiếu này về "Chờ hàng về"',
    disabled: editing || lines.length === 0,
    onClick: confirm,
  };
}
