import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CheckOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  LogoutOutlined,
  MessageOutlined,
  PaperClipOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  cashCountActual,
  cashCountDifference,
  createDefaultDenominations,
  createEmptyCashCountMember,
  createEmptyCashLine,
  emptyCashVoucherExtras,
  splitReferences,
  type CashCountDenomination,
  type CashCountDetail,
  type CashCountInput,
  type CashCountMember,
  type CashVoucher,
} from '@foodland/shared';
import { CashVoucherFormModal, type CashFormMode } from '@/features/cash/cash-vouchers';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, Checkbox, DatePicker, Form, Input, Modal, Spin, Tabs, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { cashCountsApi } from '../api/cashCountsApi';
import { createDenominationRow, denominationColumns, denominationTotalRow, withAmount, type DenominationRow } from '../config/denominationColumns';
import { useCashBookBalance, useCashCount, useDeleteCashCount, useLinkAdjustment, useSaveCashCount } from '../hooks/useCashCounts';
import { ReconcileModal } from './ReconcileModal';
import { withAccess } from '@/shared/ui';

export type CashCountFormMode = 'view' | 'edit' | 'create';

interface FormValues {
  countNo: string;
  countDate: Dayjs;
  countTime: string;
  purpose: string;
  reason: string;
  conclusion: string;
  isResolved: boolean;
}

const memberColumns: ColDef<CashCountMember>[] = [
  { field: 'fullName', headerName: 'Họ và tên', width: 260 },
  { field: 'jobTitle', headerName: 'Chức danh', width: 220 },
  { field: 'representative', headerName: 'Đại diện', flex: 1, minWidth: 240 },
];

interface CashCountFormModalProps {
  mode: CashCountFormMode;
  id: string | null;
  /** Kiểm kê đến ngày khi thêm mới (chọn ở hộp "Kiểm kê quỹ"). */
  toDate: string;
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: CashCountFormMode) => void;
  /** Thêm biên bản mới: quay lại hộp "Kiểm kê quỹ". */
  onAdd: () => void;
  onClose: () => void;
}

type Adjust = { mode: CashFormMode; id: string | null; draft?: CashVoucher };

function CashCountFormModalView(props: CashCountFormModalProps) {
  // Đổi key để dựng lại form khi chuyển biên bản, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  // Phiếu xử lý chênh lệch đặt ngoài form để không bị khóa theo chế độ xem và không mất khi biên bản nạp lại.
  const [adjust, setAdjust] = useState<Adjust | null>(null);
  const linked = useRef(false);
  const link = useLinkAdjustment();
  const { message } = useAppApi();
  const creating = props.mode === 'create';
  const record = useCashCount(creating ? null : props.id);
  const waiting = !creating && (record.isFetching || !record.data) && !adjust;

  const saveAdjustment = (voucherId: string) => {
    // Chỉ phiếu lập ngay từ nút "Xử lý chênh lệch" mới gắn vào biên bản, mỗi biên bản một lần.
    if (linked.current || !record.data) return;
    linked.current = true;
    link.mutate(
      { id: record.data.id, voucherId },
      { onSuccess: () => message.success('Đã gắn phiếu xử lý chênh lệch vào biên bản.') },
    );
  };

  return (
    <>
      <Modal open width="min(1180px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
        {waiting ? (
          <Spin />
        ) : (
          <CashCountForm
            key={`${creating ? 'new' : props.id}-${round}-${record.data?.adjustVoucherId ?? ''}`}
            {...props}
            record={creating ? undefined : record.data}
            onReset={() => setRound((n) => n + 1)}
            onAdjust={(draft) => {
              linked.current = false;
              setAdjust({ mode: 'create', id: null, draft });
            }}
          />
        )}
      </Modal>
      {adjust?.draft || adjust?.id ? (
        <CashVoucherFormModal
          mode={adjust.mode}
          id={adjust.id}
          kind={adjust.draft?.kind ?? 'payment'}
          draft={adjust.draft}
          onNavigate={(voucherId) => {
            if (adjust.mode === 'create') saveAdjustment(voucherId);
            setAdjust((c) => c && { ...c, id: voucherId });
          }}
          onModeChange={(mode) => setAdjust((c) => c && { mode, id: mode === 'create' ? null : c.id, draft: mode === 'create' ? c.draft : undefined })}
          onClose={() => setAdjust(null)}
        />
      ) : null}
    </>
  );
}

export const CashCountFormModal = withAccess(['cash'], CashCountFormModalView);

function CashCountForm({
  mode,
  record,
  toDate: newToDate,
  ids = [],
  onNavigate,
  onModeChange,
  onAdd,
  onClose,
  onReset,
  onAdjust,
}: CashCountFormModalProps & { record?: CashCountDetail; onReset: () => void; onAdjust: (draft: CashVoucher) => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveCashCount();
  const remove = useDeleteCashCount();
  const readOnly = mode === 'view';
  const toDate = record?.toDate ?? newToDate;

  const [denominations, setDenominations] = useState<CashCountDenomination[]>(() => record?.denominations ?? createDefaultDenominations());
  const [members, setMembers] = useState<CashCountMember[]>(record?.members ?? []);
  const [pickingReference, setPickingReference] = useState(false);
  const [reconciling, setReconciling] = useState(false);

  useEffect(() => {
    if (record) return;
    void cashCountsApi.nextNo().then((countNo) => form.setFieldsValue({ countNo }));
  }, [record, form]);

  // Số dư theo sổ: chốt lúc kiểm; biên bản đã có thì giữ số đã chốt.
  const book = useCashBookBalance(toDate, !record);
  const bookBalance = record?.bookBalance ?? book.data ?? 0;
  const actual = cashCountActual(denominations);
  const difference = cashCountDifference(bookBalance, denominations);
  const isResolved = Form.useWatch('isResolved', form) ?? record?.isResolved ?? false;
  const [reference, setReference] = useState(record?.referenceNote ?? '');
  const references = splitReferences(reference);

  const columns = useMemo(() => denominationColumns(!readOnly), [readOnly]);

  const handleChange = (next: DenominationRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setDenominations(next);
      return;
    }
    setDenominations(next.map((row) => (row.id === edited.id ? withAmount(row) : row)));
  };

  const submit = async () => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    const values = form.getFieldsValue(true) as FormValues;
    const input: CashCountInput = {
      countNo: values.countNo.trim(),
      countDate: values.countDate.format(ISO_DATE),
      countTime: values.countTime ?? '',
      toDate,
      currencyCode: 'VND',
      purpose: values.purpose ?? '',
      referenceNote: reference,
      bookBalance,
      denominations: denominations.map(withAmount),
      members: members.filter((m) => m.fullName.trim()),
      reason: values.reason ?? '',
      conclusion: values.conclusion ?? '',
      isResolved: values.isResolved ?? false,
      adjustVoucherId: record?.adjustVoucherId ?? null,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu biên bản kiểm kê quỹ.');
      onNavigate(saved.id);
      onModeChange('view');
      onReset();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa biên bản kiểm kê quỹ',
      content: `Bạn có chắc muốn xóa "${record.countNo}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(record.id);
          message.success('Đã xóa biên bản.');
          onClose();
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  /** Quỹ thiếu (I > II): lập phiếu chi; quỹ thừa: lập phiếu thu. TK 1381, 3381 là `[GIẢ ĐỊNH]`. */
  const handleAdjust = () => {
    if (!record || difference === 0) return;
    const payment = difference > 0;
    const today = dayjs().format(ISO_DATE);
    onAdjust({
      id: '',
      ...emptyCashVoucherExtras(),
      kind: payment ? 'payment' : 'receipt',
      method: 'cash',
      bankAccountId: null,
      voucherNo: '',
      postingDate: today,
      voucherDate: today,
      partnerId: null,
      partnerCode: '',
      partnerName: '',
      address: '',
      person: '',
      reason: 'other',
      reasonText: payment ? 'Chi khác' : 'Thu khác',
      employeeId: null,
      attached: '',
      referenceNote: '',
      currencyCode: 'VND',
      exchangeRate: 1,
      settlements: [],
      lines: [
        {
          ...createEmptyCashLine(),
          description: `Xử lý chênh lệch ${payment ? 'thiếu' : 'thừa'} quỹ theo biên bản kiểm kê ${record.countNo}`,
          debitAccount: payment ? '1381' : '1111',
          creditAccount: payment ? '1111' : '3381',
          amount: Math.abs(difference),
        },
      ],
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const index = record ? ids.indexOf(record.id) : -1;
  const canAdjust = readOnly && !!record && !isResolved && difference !== 0;

  const actions: ToolbarAction[] = [
    { key: 'prev', label: 'Trước', icon: <ArrowLeftOutlined />, disabled: !readOnly || index <= 0, onClick: () => onNavigate(ids[index - 1]!) },
    { key: 'next', label: 'Sau', icon: <ArrowRightOutlined />, disabled: !readOnly || index < 0 || index >= ids.length - 1, onClick: () => onNavigate(ids[index + 1]!) },
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, disabled: !readOnly, onClick: onAdd },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: !readOnly || !record, onClick: () => onModeChange('edit') },
    { key: 'save', label: 'Cất', icon: <SaveOutlined />, disabled: readOnly, onClick: () => void submit() },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, disabled: !readOnly || !record, onClick: handleDelete },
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
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: !readOnly, onClick: onReset },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, onClick: notReady },
    { key: 'attach', label: 'Đính kèm', icon: <PaperClipOutlined />, onClick: notReady },
    {
      key: 'adjust',
      label: 'Xử lý chênh lệch',
      icon: <CheckOutlined />,
      title: difference === 0 ? 'Không có chênh lệch' : isResolved ? 'Đã xử lý chênh lệch' : undefined,
      disabled: !canAdjust,
      onClick: handleAdjust,
    },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: readOnly ? <LogoutOutlined /> : <CloseCircleOutlined />, onClick: onClose },
  ];

  const infoTab = (
    <div className="po-header count-tab">
      <fieldset className="po-box">
        <legend>Thông tin chung</legend>
        <Form.Item name="purpose" label="Mục đích">
          <Input />
        </Form.Item>
        <div className="po-row">
          <Form.Item label="Kiểm kê đến ngày" style={{ flex: 1 }}>
            <Input disabled value={dayjs(toDate).format('DD/MM/YYYY')} />
          </Form.Item>
          <Form.Item label="Loại tiền" labelCol={{ flex: '80px' }} style={{ flex: 1 }}>
            <Input disabled value="VND" />
          </Form.Item>
        </div>
        <Form.Item label="Tham chiếu">
          <span className="po-refs">{references.join(', ')}</span>
          <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
        </Form.Item>
      </fieldset>
      <fieldset className="po-box">
        <legend>Biên bản</legend>
        <Form.Item name="countNo" label="Số" rules={[{ required: true, whitespace: true, message: 'Nhập số' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="countDate" label="Ngày" rules={[{ required: true, message: 'Chọn ngày' }]}>
          <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="countTime" label="Giờ">
          <Input />
        </Form.Item>
      </fieldset>
    </div>
  );

  return (
    <>
      <Form<FormValues>
        form={form}
        size="small"
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '128px' }}
        wrapperCol={{ flex: 1 }}
        disabled={readOnly}
        className="po-form"
        initialValues={{
          countNo: record?.countNo ?? '',
          countDate: record ? dayjs(record.countDate) : dayjs(),
          countTime: record?.countTime ?? dayjs().format('HH:mm:ss'),
          purpose: record?.purpose ?? '',
          reason: record?.reason ?? '',
          conclusion: record?.conclusion ?? '',
          isResolved: record?.isResolved ?? false,
        }}
      >
        {/* Thanh công cụ không bị khóa theo chế độ xem của form. */}
        <Form component={false} disabled={false}>
          <Toolbar actions={actions} stacked />
        </Form>
        <div className="count-title">
          <h2>Bảng kiểm kê quỹ</h2>
          {isResolved && <span className="count-stamp">ĐÃ XỬ LÝ CHÊNH LỆCH</span>}
        </div>

        <Tabs
          size="small"
          items={[
            { key: 'info', label: 'Kiểm kê', children: infoTab, forceRender: true },
            {
              key: 'members',
              label: 'Thành viên tham gia',
              forceRender: true,
              children: (
                <div className="count-tab">
                  <EditableListGrid<CashCountMember>
                    rows={members}
                    columns={memberColumns}
                    createRow={createEmptyCashCountMember}
                    onChange={setMembers}
                    readOnly={readOnly}
                    height={140}
                  />
                </div>
              ),
            },
            {
              key: 'result',
              label: 'Kết quả xử lý',
              forceRender: true,
              children: (
                <div className="count-tab">
                  <Form.Item name="reason" label="Lý do">
                    <Input />
                  </Form.Item>
                  <Form.Item name="conclusion" label="Kết luận">
                    <Input />
                  </Form.Item>
                  <Form.Item name="isResolved" valuePropName="checked" label=" ">
                    <Checkbox disabled={readOnly || !!record?.adjustVoucherId}>Đã xử lý chênh lệch</Checkbox>
                  </Form.Item>
                  {record?.adjustVoucherNo && <div className="picker-note">Phiếu xử lý chênh lệch: {record.adjustVoucherNo}</div>}
                </div>
              ),
            },
          ]}
        />

        <div className="form-section">1. Kiểm kê thực tế</div>
        <EditableListGrid<DenominationRow>
          rows={denominations}
          columns={columns}
          createRow={createDenominationRow}
          onChange={handleChange}
          readOnly={readOnly}
          totalRow={denominationTotalRow(denominations)}
          height={290}
        />

        <div className="count-balance">
          <label>I. Số dư theo sổ kế toán tiền mặt</label>
          <Input disabled value={fmtNumber(bookBalance)} className="count-money" />
          <label>II. Số kiểm kê thực tế</label>
          <Input disabled value={fmtNumber(actual)} className="count-money" />
          <label>III. Chênh lệch (I-II)</label>
          <div className="count-diff">
            <Input disabled value={fmtNumber(difference)} className="count-money" />
            <Form component={false} disabled={false}>
              <Button size="small" onClick={() => setReconciling(true)}>
                Đối chiếu ...
              </Button>
            </Form>
          </div>
        </div>
      </Form>

      {pickingReference && (
        <ReferencePickerModal
          picked={references}
          onPick={(added) => setReference([...references, ...added].join(', '))}
          onClose={() => setPickingReference(false)}
        />
      )}
      {reconciling && <ReconcileModal toDate={toDate} onClose={() => setReconciling(false)} />}
    </>
  );
}
