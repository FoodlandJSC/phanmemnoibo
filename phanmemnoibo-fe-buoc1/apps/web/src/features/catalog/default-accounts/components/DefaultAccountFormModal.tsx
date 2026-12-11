import { useState } from 'react';
import { CloseCircleOutlined, DeleteOutlined, FileAddOutlined, PlusOutlined, SaveOutlined } from '@ant-design/icons';
import { uid, type DefaultAccount, type DefaultAccountDetail } from '@foodland/shared';
import { AccountMultiSelect, AccountSelect } from '@/features/catalog/accounts';
import { Button, Input, Modal, Table, useAppApi, SaveButton } from '@/shared/ui';
import { useSaveDefaultAccount } from '../hooks/useDefaultAccounts';

export type DefaultAccountFormMode = 'create' | 'edit' | 'copy';

interface DefaultAccountFormModalProps {
  mode: DefaultAccountFormMode;
  source?: DefaultAccount;
  onClose: () => void;
}

const newDetail = (column = ''): DefaultAccountDetail => ({ id: uid(), column, filterAccounts: [], defaultAccount: '' });

/**
 * Thêm, sửa loại chứng từ của Tài khoản ngầm định. Ảnh MISA chỉ có lưới, chưa có form: người dùng yêu cầu có chức năng
 * Thêm để tự nhập khi chuyển dữ liệu từ phần mềm cũ (07/12/2026). `[GIẢ ĐỊNH]` bố cục form: tên loại chứng từ và bảng
 * chi tiết (Tên cột, Lọc tài khoản, TK ngầm định), mỗi loại thường có hai dòng TK Nợ, TK Có.
 */
export function DefaultAccountFormModal({ mode, source, onClose }: DefaultAccountFormModalProps) {
  // "Cất & Thêm" dựng lại form trống bằng cách đổi key.
  const [round, setRound] = useState(0);
  const first = round === 0;
  const currentMode = first ? mode : 'create';
  return (
    <Modal open title={currentMode === 'edit' ? 'Sửa Tài khoản ngầm định' : 'Thêm Tài khoản ngầm định'} width={900} footer={null} maskClosable={false} onCancel={onClose}>
      <DefaultAccountForm key={round} mode={currentMode} source={first ? source : undefined} onClose={onClose} onSaveAndNew={() => setRound((n) => n + 1)} />
    </Modal>
  );
}

function DefaultAccountForm({ mode, source, onClose, onSaveAndNew }: DefaultAccountFormModalProps & { onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const save = useSaveDefaultAccount();
  const [name, setName] = useState(mode === 'edit' ? (source?.name ?? '') : source ? `${source.name} (bản sao)` : '');
  const [details, setDetails] = useState<DefaultAccountDetail[]>(() =>
    source ? source.details.map((d) => ({ ...d, id: uid() })) : [newDetail('TK Nợ'), newDetail('TK Có')],
  );

  const update = (id: string, patch: Partial<DefaultAccountDetail>) => setDetails((current) => current.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  const submit = async (andNew: boolean) => {
    if (!name.trim()) {
      message.error('Nhập tên loại chứng từ.');
      return;
    }
    try {
      await save.mutateAsync({ id: mode === 'edit' ? source?.id : undefined, input: { name, details } });
      message.success('Đã lưu tài khoản ngầm định.');
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  return (
    <div className="doc-form">
      <div className="default-account-name">
        <label htmlFor="default-account-name">Tên loại chứng từ (*)</label>
        <Input id="default-account-name" autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Ví dụ: Mua hàng trong nước nhập kho - Tiền mặt" />
      </div>
      <Table<DefaultAccountDetail>
        size="small"
        pagination={false}
        rowKey="id"
        dataSource={details}
        locale={{ emptyText: 'Chưa có dòng chi tiết: bấm "Thêm dòng".' }}
        columns={[
          {
            title: 'Tên cột',
            width: 170,
            render: (_: unknown, d) => <Input aria-label="Tên cột" value={d.column} onChange={(event) => update(d.id, { column: event.target.value })} />,
          },
          {
            title: 'Lọc tài khoản',
            render: (_: unknown, d) => <AccountMultiSelect value={d.filterAccounts} onChange={(value) => update(d.id, { filterAccounts: value })} placeholder="Để trống = chọn được mọi tài khoản" />,
          },
          {
            title: 'TK ngầm định',
            width: 170,
            render: (_: unknown, d) => <AccountSelect value={d.defaultAccount || null} onChange={(value) => update(d.id, { defaultAccount: value ?? '' })} />,
          },
          {
            title: '',
            width: 44,
            render: (_: unknown, d) => <Button type="text" size="small" danger icon={<DeleteOutlined />} title="Xóa dòng" onClick={() => setDetails((current) => current.filter((x) => x.id !== d.id))} />,
          },
        ]}
      />
      <div className="default-account-add">
        <Button size="small" icon={<PlusOutlined />} onClick={() => setDetails((current) => [...current, newDetail()])}>
          Thêm dòng
        </Button>
      </div>
      <div className="form-footer">
        <SaveButton type="primary" icon={<SaveOutlined />} loading={save.isPending} onClick={() => void submit(false)}>
          Cất
        </SaveButton>
        {mode !== 'edit' && (
          <SaveButton icon={<FileAddOutlined />} loading={save.isPending} onClick={() => void submit(true)}>
            Cất & Thêm
          </SaveButton>
        )}
        <Button icon={<CloseCircleOutlined />} onClick={onClose}>
          Hủy bỏ
        </Button>
      </div>
    </div>
  );
}
