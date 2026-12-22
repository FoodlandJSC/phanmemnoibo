import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  AuditOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  FormOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
  ToolOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import {
  bankTransferTotalOf,
  createEmptyBankTransferLine,
  splitReferences,
  type BankTransfer,
  type BankTransferInput,
  type BankTransferLine,
} from '@foodland/shared';
import { bankAccountLookupColumns, useBankAccounts } from '@/features/catalog/bank-accounts';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Form, Input, InputNumber, LookupSelect, Modal, Select, Spin, Tabs, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { bankTransfersApi } from '../api/bankTransfersApi';
import { transferColumns, transferTotalRow, type TransferLineRow } from '../config/transferColumns';
import { useBankTransfer, useDeleteBankTransfer, useSaveBankTransfer } from '../hooks/useBankTransfers';
import { withAccess } from '@/shared/ui';

export type BankTransferFormMode = 'view' | 'edit' | 'create';

interface FormValues {
  transferNo: string;
  postingDate: Dayjs;
  voucherDate: Dayjs;
  fromAccountId: string | null;
  toAccountId: string | null;
  reason: string;
  currencyCode: string;
  exchangeRate: number;
}

interface BankTransferFormModalProps {
  mode: BankTransferFormMode;
  id: string | null;
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: BankTransferFormMode) => void;
  onClose: () => void;
}

/** Chuyển tiền nội bộ (ảnh MISA 07/12/2026): một phiếu, tài khoản đi và tài khoản đến đều là tài khoản ngân hàng của công ty. */
function BankTransferFormModalView(props: BankTransferFormModalProps) {
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const record = useBankTransfer(creating ? null : props.id);
  const waiting = !creating && (record.isFetching || !record.data);
  return (
    <Modal open width="min(1100px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 16 }}>
      {waiting ? (
        <Spin />
      ) : (
        <BankTransferForm key={`${creating ? 'new' : props.id}-${round}`} {...props} record={creating ? undefined : record.data} onReset={() => setRound((n) => n + 1)} />
      )}
    </Modal>
  );
}

export const BankTransferFormModal = withAccess(['bank'], BankTransferFormModalView);

function BankTransferForm({
  mode,
  record,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: BankTransferFormModalProps & { record?: BankTransfer; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const accounts = useBankAccounts();
  const save = useSaveBankTransfer();
  const remove = useDeleteBankTransfer();
  const readOnly = mode === 'view';
  const [lines, setLines] = useState<BankTransferLine[]>(record?.lines ?? []);
  const [reference, setReference] = useState(record?.referenceNote ?? '');
  const [pickingReference, setPickingReference] = useState(false);
  const references = splitReferences(reference);

  useEffect(() => {
    if (record) return;
    void bankTransfersApi.nextNo().then((transferNo) => form.setFieldsValue({ transferNo }));
  }, [record, form]);

  const fromId = (Form.useWatch('fromAccountId', { form, preserve: true }) ?? record?.fromAccountId ?? null) as string | null;
  const toId = (Form.useWatch('toAccountId', { form, preserve: true }) ?? record?.toAccountId ?? null) as string | null;
  const textOf = (id: string | null) => {
    const account = (accounts.data ?? []).find((a) => a.id === id);
    return account ? `${account.bankName} - ${account.branch}` : '';
  };

  const columns = useMemo(() => transferColumns(!readOnly), [readOnly]);
  const newLine = (): BankTransferLine => ({ ...createEmptyBankTransferLine(), description: (form.getFieldValue('reason') as string) ?? '' });

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    if (!(values.reason ?? '').trim()) {
      message.error('Nhập lý do chuyển.');
      return;
    }
    const filled = lines.filter((l) => Number(l.amount) > 0 || l.description.trim());
    const input: BankTransferInput = {
      transferNo: values.transferNo ?? '',
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      fromAccountId: values.fromAccountId ?? null,
      toAccountId: values.toAccountId ?? null,
      reason: values.reason ?? '',
      referenceNote: reference,
      currencyCode: values.currencyCode ?? 'VND',
      exchangeRate: values.exchangeRate ?? 1,
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu phiếu chuyển tiền nội bộ.');
      onNavigate(saved.id);
      onModeChange('view');
      onReset();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được phiếu.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa phiếu chuyển tiền nội bộ',
      content: `Bạn có chắc muốn xóa phiếu ${record.transferNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(record.id);
          message.success('Đã xóa phiếu.');
          onClose();
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const index = record ? ids.indexOf(record.id) : -1;
  const editing = !readOnly;
  const actions: ToolbarAction[] = [
    { key: 'prev', label: 'Trước', icon: <ArrowLeftOutlined />, disabled: editing || index <= 0, onClick: () => onNavigate(ids[index - 1]!) },
    { key: 'next', label: 'Sau', icon: <ArrowRightOutlined />, disabled: editing || index < 0 || index >= ids.length - 1, onClick: () => onNavigate(ids[index + 1]!) },
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, disabled: editing, onClick: () => onModeChange('create') },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: editing, onClick: () => onModeChange('edit') },
    { key: 'quick-edit', label: 'Sửa nhanh', icon: <FormOutlined />, disabled: editing, onClick: notReady },
    { key: 'save', label: 'Cất', icon: <SaveOutlined />, disabled: readOnly || save.isPending, onClick: () => void submit() },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, disabled: editing || !record, onClick: handleDelete },
    {
      key: 'undo',
      label: 'Hoãn',
      icon: <UndoOutlined />,
      disabled: readOnly,
      onClick: () => {
        if (!record) return onClose();
        onModeChange('view');
        onReset();
      },
    },
    { key: 'post', label: 'Ghi sổ', icon: <AuditOutlined />, disabled: editing, onClick: notReady },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: onReset },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const accountItem = (name: 'fromAccountId' | 'toAccountId', label: string, text: string) => (
    <Form.Item label={label}>
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name={name} noStyle>
            <LookupSelect rows={(accounts.data ?? []).filter((a) => a.isActive || a.id === fromId || a.id === toId)} columns={bankAccountLookupColumns} getValue={(a) => a.id} getLabel={(a) => a.accountNumber} disabled={readOnly} />
          </Form.Item>
        </div>
        <Input aria-label={`Ngân hàng ${label.toLowerCase()}`} disabled value={text} />
      </div>
    </Form.Item>
  );

  return (
    <>
      <Toolbar actions={actions} stacked />
      <Form<FormValues>
        form={form}
        size="small"
        disabled={readOnly}
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '112px' }}
        wrapperCol={{ flex: 1 }}
        className="po-form"
        initialValues={{
          transferNo: record?.transferNo ?? '',
          postingDate: record ? dayjs(record.postingDate) : dayjs(),
          voucherDate: record ? dayjs(record.voucherDate) : dayjs(),
          fromAccountId: record?.fromAccountId ?? null,
          toAccountId: record?.toAccountId ?? null,
          reason: record?.reason ?? '',
          currencyCode: record?.currencyCode ?? 'VND',
          exchangeRate: record?.exchangeRate ?? 1,
        }}
      >
        <div className="voucher-title">
          <h2>Chuyển tiền nội bộ</h2>
        </div>
        <div className="po-header voucher-head transfer-head">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            {accountItem('fromAccountId', 'Tài khoản đi', textOf(fromId))}
            {accountItem('toAccountId', 'Tài khoản đến', textOf(toId))}
            <Form.Item name="reason" label="Lý do chuyển" required>
              <Input />
            </Form.Item>
            <Form.Item label="Tham chiếu">
              <span className="po-refs">{references.join(', ')}</span>
              <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
            </Form.Item>
          </fieldset>
          <fieldset className="po-box">
            <legend>Chứng từ</legend>
            <Form.Item name="postingDate" label="Ngày hạch toán">
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="voucherDate" label="Ngày chứng từ">
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="transferNo" label="Số chứng từ">
              <Input />
            </Form.Item>
          </fieldset>
        </div>

        <Tabs
          size="small"
          items={[
            {
              key: 'lines',
              label: '1. Chi tiết',
              children: (
                <EditableListGrid<TransferLineRow>
                  rows={lines}
                  columns={columns}
                  createRow={newLine}
                  onChange={setLines}
                  readOnly={readOnly}
                  totalRow={transferTotalRow(lines)}
                  height={290}
                />
              ),
            },
          ]}
          tabBarExtraContent={
            <div className="po-currency">
              <span>Loại tiền</span>
              <Form.Item name="currencyCode" noStyle>
                <Select style={{ width: 90 }} options={[{ value: 'VND', label: 'VND' }]} />
              </Form.Item>
              <span>Tỷ giá</span>
              <Form.Item name="exchangeRate" noStyle>
                <InputNumber disabled style={{ width: 90 }} />
              </Form.Item>
            </div>
          }
        />
        <div className="picker-note">Tổng chuyển: {bankTransferTotalOf(lines).toLocaleString('vi-VN')} VND. Tổng số dư tiền gửi không đổi, chỉ chuyển từ tài khoản đi sang tài khoản đến.</div>
      </Form>

      {pickingReference && (
        <ReferencePickerModal picked={references} onPick={(added) => setReference([...references, ...added].join(', '))} onClose={() => setPickingReference(false)} />
      )}
    </>
  );
}
