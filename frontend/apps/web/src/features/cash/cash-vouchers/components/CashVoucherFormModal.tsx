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
  BANK_PAY_LABEL,
  BANK_PAY_METHODS,
  cashAccountOf,
  cashDocLabel,
  cashReasonsOf,
  createEmptyCashLine,
  splitReferences,
  uid,
  type AccountObject,
  type CashKind,
  type CashLine,
  type BankPayMethod,
  type CashMethod,
  type CashVoucher,
  type CashVoucherInput,
} from '@foodland/shared';
import { bankAccountLookupColumns, useBankAccounts } from '@/features/catalog/bank-accounts';
import { cashFlowItemHooks } from '@/features/catalog/cash-flow-items';
import { customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { statCodeHooks } from '@/features/catalog/stat-codes';
import { EmployeeSelect, useEmployees } from '@/features/catalog/employees';
import { useSuppliers } from '@/features/catalog/suppliers';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import {
  Button,
  DatePicker,
  Form,
  Input,
  InputNumber,
  LookupSelect,
  Modal,
  Select,
  Spin,
  Tabs,
  Toolbar,
  useAppApi,
  type ToolbarAction,
} from '@/shared/ui';
import { cashApi } from '../api/cashApi';
import { cashLineColumns, cashTotalRow, type CashLineRow } from '../config/lineColumns';
import { cashTaxColumns, cashTaxTotalRow } from '../config/taxColumns';
import { useCashVoucher, useDeleteCash, useSaveCash } from '../hooks/useCash';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type CashFormMode = 'view' | 'edit' | 'create';

type FormValues = Omit<CashVoucherInput, 'lines' | 'postingDate' | 'voucherDate' | 'partnerId' | 'settlements' | 'idIssueDate'> & {
  partnerId?: string | null;
  idIssueDate?: Dayjs | null;
  postingDate: Dayjs;
  voucherDate: Dayjs;
};

const getId = (o: AccountObject) => o.id;
const getCode = (o: AccountObject) => o.code;

interface CashVoucherFormModalProps {
  mode: CashFormMode;
  id: string | null;
  /** Loại phiếu khi thêm mới. */
  kind: CashKind;
  /** Tiền mặt hay tiền gửi khi thêm mới (mặc định tiền mặt). */
  method?: CashMethod;
  /** Nhân bản từ phiếu này. */
  draft?: CashVoucher;
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: CashFormMode) => void;
  onClose: () => void;
}

function CashVoucherFormModalView(props: CashVoucherFormModalProps) {
  // Đổi key để dựng lại form khi chuyển phiếu, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const record = useCashVoucher(creating ? null : props.id);
  const waiting = !creating && (record.isFetching || !record.data);
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <CashVoucherForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : record.data}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const CashVoucherFormModal = withAccess((props) => (props.method ? [props.method] : ['cash', 'bank']), CashVoucherFormModalView);

function initialValues(kind: CashKind, source?: CashVoucher, copying = false): Partial<FormValues> {
  const today = dayjs();
  const reasons = cashReasonsOf(source?.kind ?? kind);
  // Mặc định "Thu khác", "Chi khác" như MISA.
  const first = reasons.find((r) => r.value === 'other') ?? reasons[reasons.length - 1]!;
  return {
    kind: source?.kind ?? kind,
    bankAccountId: source?.bankAccountId ?? null,
    bankPayMethod: source?.bankPayMethod ?? null,
    receiverAccountNo: source?.receiverAccountNo ?? '',
    receiverBankName: source?.receiverBankName ?? '',
    idNo: source?.idNo ?? '',
    idIssueDate: source?.idIssueDate ? dayjs(source.idIssueDate) : null,
    idIssuePlace: source?.idIssuePlace ?? '',
    voucherNo: copying ? '' : (source?.voucherNo ?? ''),
    postingDate: source && !copying ? dayjs(source.postingDate) : today,
    voucherDate: source && !copying ? dayjs(source.voucherDate) : today,
    partnerId: source?.partnerId ?? null,
    partnerCode: source?.partnerCode ?? '',
    partnerName: source?.partnerName ?? '',
    address: source?.address ?? '',
    person: source?.person ?? '',
    reason: source?.reason ?? first.value,
    reasonText: source?.reasonText ?? first.label,
    employeeId: source?.employeeId ?? null,
    attached: source?.attached ?? '',
    referenceNote: copying ? '' : (source?.referenceNote ?? ''),
    currencyCode: source?.currencyCode ?? 'VND',
    exchangeRate: source?.exchangeRate ?? 1,
  };
}

function CashVoucherForm({
  mode,
  record,
  kind: newKind,
  method: newMethod = 'cash',
  draft,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: CashVoucherFormModalProps & { record?: CashVoucher; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const employees = useEmployees();
  const bankAccounts = useBankAccounts();
  const save = useSaveCash();
  const remove = useDeleteCash();
  const readOnly = mode === 'view';

  const kind = record?.kind ?? draft?.kind ?? newKind;
  const method = record?.method ?? draft?.method ?? newMethod;
  const receipt = kind === 'receipt';
  const reasons = cashReasonsOf(kind);
  // Phiếu lập bằng "Thu tiền khách hàng", "Trả tiền nhà cung cấp" thì giữ nguyên dòng hạch toán.
  const linesLocked = (record?.settlements.length ?? 0) > 0;

  const bankPay = method === 'bank' && !receipt;
  const [initial] = useState(() => {
    const values = initialValues(newKind, record ?? draft, !record && Boolean(draft));
    return bankPay && !values.bankPayMethod ? { ...values, bankPayMethod: 'transfer' as BankPayMethod } : values;
  });
  const [lines, setLines] = useState<CashLine[]>(
    () => record?.lines ?? draft?.lines.map((l) => ({ ...l, id: uid() })) ?? [],
  );
  const [pickingReference, setPickingReference] = useState(false);

  const watched = { form, preserve: true };
  const payMode = (Form.useWatch('bankPayMethod', watched) ?? initial.bankPayMethod ?? null) as BankPayMethod | null;

  // Phiếu tiền gửi mới tự chọn tài khoản đặt "Ngầm định khi" đúng loại phiếu `[GIẢ ĐỊNH]`.
  useEffect(() => {
    if (record || draft || method !== 'bank' || form.getFieldValue('bankAccountId')) return;
    const preferred = bankAccounts.data?.find((a) => a.isActive && (a.defaultFor === 'both' || a.defaultFor === kind));
    if (preferred) form.setFieldsValue({ bankAccountId: preferred.id });
  }, [record, draft, method, kind, bankAccounts.data, form]);

  useEffect(() => {
    if (record) return;
    void cashApi.nextNumber(kind, method, bankPay ? payMode : null).then((voucherNo) => form.setFieldsValue({ voucherNo }));
  }, [record, kind, method, bankPay, payMode, form]);

  const reason = Form.useWatch('reason', watched) ?? initial.reason;
  const partnerId = Form.useWatch('partnerId', watched) ?? initial.partnerId;
  const bankAccountId = Form.useWatch('bankAccountId', watched) ?? initial.bankAccountId ?? null;
  const referenceNote = Form.useWatch('referenceNote', watched) ?? initial.referenceNote ?? '';
  const references = splitReferences(referenceNote);

  // Đối tượng: khách hàng, nhà cung cấp, nhân viên.
  const partnerRows = useMemo(
    () => [...new Map([...(customers.data ?? []), ...(suppliers.data ?? []), ...(employees.data ?? [])].map((o) => [o.id, o])).values()].filter((o) => o.isActive || o.id === partnerId),
    [customers.data, suppliers.data, employees.data, partnerId],
  );
  const partnerBankAccounts = partnerRows.find((p) => p.id === partnerId)?.bankAccounts ?? [];
  const bankAccount = (bankAccounts.data ?? []).find((a) => a.id === bankAccountId);
  const bankAccountText = bankAccount ? `${bankAccount.bankName} - ${bankAccount.branch}` : '';
  const reasonAccount = (value: string) => reasons.find((r) => r.value === value)?.account ?? '';

  const newLine = (): CashLine => {
    const values = form.getFieldsValue(true) as FormValues;
    const partner = partnerRows.find((p) => p.id === values.partnerId);
    return {
      ...createEmptyCashLine(),
      description: values.reasonText ?? '',
      debitAccount: receipt ? cashAccountOf(method) : reasonAccount(values.reason),
      creditAccount: receipt ? reasonAccount(values.reason) : cashAccountOf(method),
      partnerId: partner?.id ?? null,
      partnerCode: partner?.code ?? '',
      partnerName: partner?.name ?? '',
    };
  };

  const handleLinesChange = (next: CashLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        if (edited.field === 'vendorCode') {
          const vendor = (suppliers.data ?? []).find((v) => v.code.toLowerCase() === line.vendorCode.trim().toLowerCase());
          return { ...line, vendorId: vendor?.id ?? null, vendorName: vendor?.name ?? '', vendorTaxCode: vendor?.taxCode ?? '' };
        }
        // Tiền thuế = giá trị chưa thuế × % thuế khi sửa một trong hai `[GIẢ ĐỊNH]`; sửa tay tiền thuế vẫn được.
        if (edited.field === 'preTaxAmount' || edited.field === 'vatRate') {
          return { ...line, vatAmount: Math.round(((Number(line.preTaxAmount) || 0) * (Number(line.vatRate) || 0)) / 100) };
        }
        if (edited.field !== 'partnerCode') return line;
        const partner = partnerRows.find((p) => p.code.toLowerCase() === line.partnerCode.trim().toLowerCase());
        return { ...line, partnerId: partner?.id ?? null, partnerName: partner?.name ?? '' };
      }),
    );
  };

  const fillPartner = (partner: AccountObject | undefined) => {
    const firstBank = partner?.bankAccounts[0];
    form.setFieldsValue({
      partnerCode: partner?.code ?? '',
      partnerName: partner?.name ?? '',
      address: partner?.address ?? '',
      receiverAccountNo: firstBank?.accountNumber ?? '',
      receiverBankName: firstBank ? `${firstBank.bankName} - ${firstBank.branch}` : '',
    });
    // Dòng chưa có đối tượng lấy theo đối tượng của phiếu.
    setLines((current) =>
      current.map((l) =>
        l.partnerId || !partner ? l : { ...l, partnerId: partner.id, partnerCode: partner.code, partnerName: partner.name },
      ),
    );
  };

  /** Đổi lý do thì đổi diễn giải và TK gợi ý của những dòng còn giữ giá trị gợi ý cũ. */
  const handleValuesChange = (changed: Partial<FormValues>) => {
    if ('receiverAccountNo' in changed) {
      const account = partnerBankAccounts.find((a) => a.accountNumber === changed.receiverAccountNo);
      form.setFieldsValue({ receiverBankName: account ? `${account.bankName} - ${account.branch}` : '' });
    }
    if (!('reason' in changed)) return;
    const previous = reasonAccount(reason ?? '');
    const next = reasons.find((r) => r.value === changed.reason);
    if (!next) return;
    form.setFieldsValue({ reasonText: next.label });
    setLines((current) =>
      current.map((l) => ({
        ...l,
        ...(receipt ? (l.creditAccount === previous ? { creditAccount: next.account } : {}) : l.debitAccount === previous ? { debitAccount: next.account } : {}),
      })),
    );
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const filled = lines.filter((l) => Number(l.amount) > 0 || l.description.trim());
    if (filled.length === 0) {
      message.error('Phiếu cần có ít nhất một dòng hạch toán.');
      return;
    }
    if (!(values.reasonText ?? '').trim()) {
      message.error(receipt ? 'Nhập lý do thu.' : 'Nhập lý do chi.');
      return;
    }
    if (method === 'bank' && !values.bankAccountId) {
      message.error(receipt ? 'Chọn tài khoản ngân hàng ở "Nộp vào TK".' : 'Chọn tài khoản ngân hàng ở "Chi từ TK".');
      return;
    }
    const input: CashVoucherInput = {
      ...values,
      bankAccountId: method === 'bank' ? (values.bankAccountId ?? null) : null,
      bankPayMethod: bankPay ? (values.bankPayMethod ?? 'transfer') : null,
      receiverAccountNo: bankPay && payMode !== 'chequeCash' ? (values.receiverAccountNo ?? '') : '',
      receiverBankName: bankPay && payMode !== 'chequeCash' ? (values.receiverBankName ?? '') : '',
      idNo: bankPay && payMode === 'chequeCash' ? (values.idNo ?? '') : '',
      idIssueDate: bankPay && payMode === 'chequeCash' && values.idIssueDate ? values.idIssueDate.format(ISO_DATE) : '',
      idIssuePlace: bankPay && payMode === 'chequeCash' ? (values.idIssuePlace ?? '') : '',
      kind,
      method,
      partnerId: values.partnerId ?? null,
      employeeId: values.employeeId ?? null,
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      lines: filled,
      settlements: record?.settlements ?? [],
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success(`Đã lưu ${cashDocLabel(kind, method, input.bankPayMethod).toLowerCase()}.`);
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
      title: `Xóa ${cashDocLabel(kind, method, payMode).toLowerCase()}`,
      content: `Bạn có chắc muốn xóa phiếu ${record.voucherNo} không?${linesLocked ? ' Công nợ đã trừ theo phiếu này sẽ trở lại.' : ''}`,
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

  const flowItems = cashFlowItemHooks.useList();
  const statItems = statCodeHooks.useList();
  const columns = useMemo(
    () =>
      cashLineColumns(
        !readOnly && !linesLocked,
        method,
        (flowItems.data ?? []).filter((x) => x.isActive && x.kind === kind).map((x) => x.code),
        (statItems.data ?? []).filter((x) => x.isActive).map((x) => x.code),
      ),
    [readOnly, linesLocked, method, kind, flowItems.data, statItems.data],
  );
  const taxColumns = useMemo(() => cashTaxColumns(!readOnly && !linesLocked), [readOnly, linesLocked]);

  const partnerItem = (
    <Form.Item label="Đối tượng">
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="partnerId" noStyle>
            <PartnerPicker rows={partnerRows} disabled={readOnly} onPicked={(id) => fillPartner(partnerRows.find((o) => o.id === id))} />
          </Form.Item>
        </div>
        <Form.Item name="partnerName" noStyle>
          <Input aria-label="Tên đối tượng" />
        </Form.Item>
      </div>
    </Form.Item>
  );
  const bankItem = (
    <Form.Item label={receipt ? 'Nộp vào TK' : 'Tài khoản chi'}>
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="bankAccountId" noStyle>
            <LookupSelect
              rows={(bankAccounts.data ?? []).filter((a) => a.isActive || a.id === bankAccountId)}
              columns={bankAccountLookupColumns}
              getValue={(a) => a.id}
              getLabel={(a) => a.accountNumber}
              disabled={readOnly}
            />
          </Form.Item>
        </div>
        <Input aria-label="Tên ngân hàng" disabled value={bankAccountText} />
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
        initialValues={initial}
        onValuesChange={handleValuesChange}
      >
        <div className="voucher-title">
          <h2>{cashDocLabel(kind, method, payMode)}</h2>
          {bankPay && (
            <>
              <span className="voucher-method-label">Phương thức thanh toán</span>
              <Form.Item name="bankPayMethod" noStyle>
                <Select style={{ width: 200 }} disabled={readOnly || !!record} options={BANK_PAY_METHODS.map((m) => ({ value: m, label: BANK_PAY_LABEL[m] }))} />
              </Form.Item>
            </>
          )}
        </div>
        <div className={`po-header voucher-head${bankPay ? ' bank-pay-head' : ''}`}>
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            {bankPay && bankItem}
            {partnerItem}
            {method === 'cash' && (
              <Form.Item name="person" label={receipt ? 'Người nộp' : 'Người nhận'}>
                <Input />
              </Form.Item>
            )}
            {bankPay && payMode === 'chequeCash' ? (
              <>
                <Form.Item name="person" label="Người lĩnh tiền">
                  <Input />
                </Form.Item>
                <div className="po-row">
                  <Form.Item name="idNo" label="Số CMND">
                    <Input />
                  </Form.Item>
                  <Form.Item name="idIssueDate" label="Ngày cấp" labelCol={{ flex: '80px' }}>
                    <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
                  </Form.Item>
                  <Form.Item name="idIssuePlace" label="Nơi cấp" labelCol={{ flex: '80px' }}>
                    <Input />
                  </Form.Item>
                </div>
              </>
            ) : (
              <Form.Item name="address" label="Địa chỉ">
                <Input />
              </Form.Item>
            )}
            {method === 'bank' && receipt && bankItem}
            {bankPay && payMode !== 'chequeCash' && (
              <Form.Item label="Tài khoản nhận">
                <div className="po-row">
                  <div className="po-supplier-code">
                    <Form.Item name="receiverAccountNo" noStyle>
                      <Select
                        allowClear
                        disabled={readOnly}
                        options={partnerBankAccounts.map((a) => ({ value: a.accountNumber, label: a.accountNumber }))}
                      />
                    </Form.Item>
                  </div>
                  <Form.Item name="receiverBankName" noStyle>
                    <Input aria-label="Ngân hàng nhận" disabled />
                  </Form.Item>
                </div>
              </Form.Item>
            )}
            <Form.Item label={method === 'bank' ? (receipt ? 'Lý do thu' : 'Nội dung TT') : receipt ? 'Lý do nộp' : 'Lý do chi'} required>
              <div className="po-row">
                <Form.Item name="reason" noStyle>
                  <Select style={{ width: 280 }} options={reasons.map((r) => ({ value: r.value, label: r.label }))} />
                </Form.Item>
                <Form.Item name="reasonText" noStyle>
                  <Input aria-label="Nội dung lý do" />
                </Form.Item>
              </div>
            </Form.Item>
            <div className="po-row">
              <Form.Item name="employeeId" label={bankPay ? 'Nhân viên' : receipt ? 'Nhân viên thu' : 'Nhân viên chi'}>
                <EmployeeSelect disabled={readOnly} />
              </Form.Item>
              {method === 'cash' && (
                <Form.Item name="attached" label="Kèm theo">
                  <Input suffix="chứng từ gốc" />
                </Form.Item>
              )}
            </div>
            <Form.Item label="Tham chiếu">
              <span className="po-refs">{references.join(', ')}</span>
              <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
              <span className="po-refs-linked"><LinkedDocs kind="cashVoucher" id={record?.id} /></span>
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
            <Form.Item name="voucherNo" label="Số chứng từ">
              <Input />
            </Form.Item>
          </fieldset>
        </div>

        <Tabs
          size="small"
          items={[
            {
              key: 'lines',
              label: '1. Hạch toán',
              children: (
                <EditableListGrid<CashLineRow>
                  rows={lines}
                  columns={columns}
                  createRow={newLine}
                  onChange={handleLinesChange}
                  readOnly={readOnly || linesLocked}
                  totalRow={cashTotalRow(lines)}
                  height={290}
                />
              ),
            },
            ...(receipt
              ? []
              : [
                  {
                    key: 'tax',
                    label: '2. Thuế',
                    forceRender: true,
                    children: (
                      <EditableListGrid<CashLineRow>
                        rows={lines}
                        columns={taxColumns}
                        createRow={newLine}
                        onChange={handleLinesChange}
                        readOnly={readOnly || linesLocked}
                        totalRow={cashTaxTotalRow(lines)}
                        height={290}
                      />
                    ),
                  },
                ]),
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
        {linesLocked && !readOnly && (
          <div className="picker-note">Phiếu này lập từ hộp thu (trả) tiền theo hóa đơn nên không sửa dòng hạch toán; muốn đổi thì xóa rồi lập lại.</div>
        )}
      </Form>

      {pickingReference && (
        <ReferencePickerModal
          picked={references}
          onPick={(added) => form.setFieldsValue({ referenceNote: [...references, ...added].join(', ') })}
          onClose={() => setPickingReference(false)}
        />
      )}
    </>
  );
}

/** Ô chọn mã đối tượng. */
function PartnerPicker({
  value,
  onChange,
  onPicked,
  ...props
}: {
  value?: string | null;
  onChange?: (value: string | null) => void;
  onPicked: (value: string | null) => void;
  rows: AccountObject[];
  disabled: boolean;
}) {
  return (
    <LookupSelect
      {...props}
      columns={customerLookupColumns}
      getValue={getId}
      getLabel={getCode}
      value={value}
      onChange={(next) => {
        onChange?.(next);
        onPicked(next);
      }}
    />
  );
}
