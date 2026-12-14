import { useState } from 'react';
import type { Account, OpeningAmounts } from '@foodland/shared';
import { Button, Form, Input, Modal, NumberInput, useAppApi, SaveButton } from '@/shared/ui';
import { openingApi } from '../api/openingApi';
import { useOpeningMutation } from '../hooks/useOpening';

/** Nhập số dư một tài khoản không theo dõi chi tiết theo đối tượng, tài khoản ngân hàng. */
export function AccountBalanceModal({ account, current, onClose }: { account: Account; current: OpeningAmounts; onClose: () => void }) {
  const { message } = useAppApi();
  const [debit, setDebit] = useState(current.debit);
  const [credit, setCredit] = useState(current.credit);
  const save = useOpeningMutation((amounts: OpeningAmounts) => openingApi.saveAccount(account.code, amounts));

  const handleSave = async () => {
    try {
      await save.mutateAsync({ debit, credit });
      message.success('Đã cất số dư.');
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không cất được.');
    }
  };

  return (
    <Modal
      open
      title="Nhập số dư tài khoản"
      width={520}
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <SaveButton key="save" type="primary" loading={save.isPending} onClick={() => void handleSave()}>
          Cất
        </SaveButton>,
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <Form labelCol={{ flex: '120px' }} labelAlign="left" colon={false} size="small">
        <Form.Item label="Số tài khoản">
          <Input value={`${account.code} - ${account.name}`} readOnly />
        </Form.Item>
        <Form.Item label="Loại tiền">
          <Input value="VND" readOnly style={{ width: 100 }} />
        </Form.Item>
        <Form.Item label="Dư Nợ" htmlFor="opening-debit">
          <NumberInput id="opening-debit" value={debit} onChange={(v) => setDebit(v ?? 0)} />
        </Form.Item>
        <Form.Item label="Dư Có" htmlFor="opening-credit">
          <NumberInput id="opening-credit" value={credit} onChange={(v) => setCredit(v ?? 0)} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
