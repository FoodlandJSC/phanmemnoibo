import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  MailOutlined,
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
  computeQuotationLine,
  computeQuotationTotals,
  createEmptyQuotationLine,
  salePriceOf,
  splitReferences,
  uid,
  type AccountObject,
  type Quotation,
  type QuotationInput,
  type QuotationLine,
} from '@foodland/shared';
import { CustomerFormModal, customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { customerPricesApi, useCustomerPrices } from '@/features/sales/customer-prices';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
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
  Toolbar,
  useAppApi,
  type ToolbarAction,
} from '@/shared/ui';
import { quotationsApi } from '../api/quotationsApi';
import { quotationColumns, quotationTotalRow, type QuotationLineRow } from '../config/lineColumns';
import { useDeleteQuotation, useQuotation, useSaveQuotation } from '../hooks/useQuotations';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type QuotationFormMode = 'view' | 'edit' | 'create';

type FormValues = Omit<QuotationInput, 'lines' | 'quoteDate' | 'validUntil' | 'customerId'> & {
  customerId?: string;
  quoteDate: Dayjs;
  validUntil: Dayjs | null;
};

const getId = (c: AccountObject) => c.id;
const getCode = (c: AccountObject) => c.code;

interface QuotationFormModalProps {
  mode: QuotationFormMode;
  id: string | null;
  /** Nhân bản từ báo giá này. */
  draft?: Quotation;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: QuotationFormMode) => void;
  onClose: () => void;
}

function QuotationFormModalView(props: QuotationFormModalProps) {
  // Đổi key để dựng lại form khi chuyển báo giá, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const quote = useQuotation(creating ? null : props.id);
  const waiting = !creating && (quote.isFetching || !quote.data);
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <QuotationForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : quote.data}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const QuotationFormModal = withAccess(['quotations'], QuotationFormModalView);

function initialValues(source?: Quotation, copying = false): Partial<FormValues> {
  const today = dayjs();
  return {
    quoteNo: copying ? '' : (source?.quoteNo ?? ''),
    quoteDate: source && !copying ? dayjs(source.quoteDate) : today,
    validUntil: source?.validUntil && !copying ? dayjs(source.validUntil) : null,
    customerId: source?.customerId,
    customerCode: source?.customerCode ?? '',
    customerName: source?.customerName ?? '',
    address: source?.address ?? '',
    taxCode: source?.taxCode ?? '',
    contactName: source?.contactName ?? '',
    note: source?.note ?? '',
    salesPersonId: source?.salesPersonId ?? null,
    referenceNote: copying ? '' : (source?.referenceNote ?? ''),
    currencyCode: source?.currencyCode ?? 'VND',
    exchangeRate: source?.exchangeRate ?? 1,
  };
}

function QuotationForm({
  mode,
  record,
  draft,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: QuotationFormModalProps & { record?: Quotation; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const customers = useCustomers();
  const items = useItems();
  const save = useSaveQuotation();
  const remove = useDeleteQuotation();
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record ?? draft, !record && Boolean(draft)));
  const [lines, setLines] = useState<QuotationLine[]>(
    () => record?.lines ?? draft?.lines.map((l) => ({ ...l, id: uid() })) ?? [],
  );
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [pickingReference, setPickingReference] = useState(false);

  useEffect(() => {
    if (record) return;
    void quotationsApi.nextNo().then((quoteNo) => form.setFieldsValue({ quoteNo }));
  }, [record, form]);

  const customerId = Form.useWatch('customerId', form) ?? initial.customerId;
  const referenceNote = Form.useWatch('referenceNote', form) ?? initial.referenceNote ?? '';
  const references = splitReferences(referenceNote);
  const prices = useCustomerPrices(readOnly ? null : customerId);

  const applyItem = (line: QuotationLine, code: string): QuotationLine => {
    const item = items.data?.find((i) => i.code === code);
    if (!item) return line;
    return {
      ...line,
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      unit: item.unit,
      unitPrice: salePriceOf(item, prices.data),
      vatRate: item.vatRate ?? 0,
    };
  };

  const handleLinesChange = (next: QuotationLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        let row: QuotationLine = line;
        if (edited.field === 'itemCode') row = applyItem(row, line.itemCode);
        // Bỏ tích khuyến mại thì lấy lại giá bán.
        if (edited.field === 'isPromotion' && !row.isPromotion) {
          const item = items.data?.find((i) => i.id === row.itemId);
          if (item) row = { ...row, unitPrice: salePriceOf(item, prices.data) };
        }
        return computeQuotationLine(row);
      }),
    );
  };

  const { addItem, itemModal } = useQuickAddItem(items.data, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );

  const columns = useMemo(
    () => quotationColumns({ editable: !readOnly, items: (items.data ?? []).filter((i) => i.isActive), onAddItem: addItem }),
    [readOnly, items.data, addItem],
  );
  const totals = computeQuotationTotals(lines);
  const createLine = (): QuotationLineRow => createEmptyQuotationLine();

  /** Giá bán theo từng khách nên đổi khách thì lấy lại giá cho các dòng đã nhập. */
  const fillCustomer = async (customer: AccountObject | undefined) => {
    form.setFieldsValue({
      customerCode: customer?.code ?? '',
      customerName: customer?.name ?? '',
      address: customer?.address ?? '',
      taxCode: customer?.taxCode ?? '',
      contactName: customer?.contactName ?? '',
      salesPersonId: customer?.salesPersonId ?? form.getFieldValue('salesPersonId') ?? null,
    });
    if (!customer) return;
    const known = await customerPricesApi.list(customer.id);
    setLines((current) =>
      current.map((line) => {
        const item = items.data?.find((i) => i.id === line.itemId);
        return item ? computeQuotationLine({ ...line, unitPrice: salePriceOf(item, known) }) : line;
      }),
    );
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const customer = customers.data?.find((c) => c.id === values.customerId);
    if (!customer) {
      message.error('Vui lòng chọn khách hàng.');
      return;
    }
    if (!values.quoteNo.trim()) {
      message.error('Nhập số báo giá.');
      return;
    }
    if (!values.salesPersonId) {
      message.error('Chọn NV bán hàng.');
      return;
    }
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) {
      message.error('Báo giá cần có ít nhất một dòng hàng.');
      return;
    }
    if (filled.some((l) => !(l.quantity > 0))) {
      message.error('Số lượng của các dòng hàng phải lớn hơn 0.');
      return;
    }
    const input: QuotationInput = {
      ...values,
      quoteNo: values.quoteNo.trim(),
      customerId: customer.id,
      customerCode: customer.code,
      customerName: values.customerName.trim() || customer.name,
      salesPersonId: values.salesPersonId ?? null,
      quoteDate: values.quoteDate.format(ISO_DATE),
      validUntil: values.validUntil ? values.validUntil.format(ISO_DATE) : null,
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu báo giá.');
      onNavigate(saved.id);
      onModeChange('view');
      onReset();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được báo giá.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa báo giá',
      content: `Bạn có chắc muốn xóa báo giá ${record.quoteNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(record.id);
          message.success('Đã xóa báo giá.');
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
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: onReset },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    { key: 'send', label: 'Gửi email, Zalo', icon: <MailOutlined />, disabled: editing, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const customerRows = (customers.data ?? []).filter((c) => c.isActive || c.id === customerId);
  const total = (label: string, value: number) => (
    <div className="po-total-item">
      <span className="po-total-label">{label}</span>
      <span className="po-total-value">{fmtNumber(value)}</span>
    </div>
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
      >
        <div className="voucher-title">
          <h2>Báo giá</h2>
        </div>
        <div className="po-header voucher-head">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item label="Khách hàng" required>
              <div className="po-row">
                <div className="po-supplier-code">
                  <Form.Item name="customerId" noStyle>
                    <CustomerPicker
                      rows={customerRows}
                      disabled={readOnly}
                      onAdd={() => setAddingCustomer(true)}
                      onPicked={(id) => void fillCustomer(customers.data?.find((c) => c.id === id))}
                    />
                  </Form.Item>
                </div>
                <Form.Item name="customerName" noStyle>
                  <Input aria-label="Tên khách hàng" />
                </Form.Item>
              </div>
            </Form.Item>
            <Form.Item name="address" label="Địa chỉ">
              <Input />
            </Form.Item>
            <div className="po-row">
              <Form.Item name="taxCode" label="Mã số thuế">
                <Input />
              </Form.Item>
              <Form.Item name="contactName" label="Người liên hệ">
                <Input />
              </Form.Item>
            </div>
            <Form.Item name="note" label="Ghi chú">
              <Input />
            </Form.Item>
            <Form.Item name="salesPersonId" label="NV bán hàng" required>
              <EmployeeSelect disabled={readOnly} />
            </Form.Item>
            <Form.Item label="Tham chiếu">
              <span className="po-refs">{references.join(', ')}</span>
              <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
              <span className="po-refs-linked"><LinkedDocs kind="quotation" id={record?.id} /></span>
            </Form.Item>
          </fieldset>
          <fieldset className="po-box">
            <legend>Báo giá</legend>
            <Form.Item name="quoteNo" label="Số báo giá">
              <Input />
            </Form.Item>
            <Form.Item name="quoteDate" label="Ngày báo giá">
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="validUntil" label="Hiệu lực đến">
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
          </fieldset>
        </div>

        <div className="quote-lines-head">
          <span className="quote-lines-tab">1. Hàng tiền</span>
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
        </div>
        <EditableListGrid<QuotationLineRow>
          rows={lines}
          columns={columns}
          createRow={createLine}
          onChange={handleLinesChange}
          readOnly={readOnly}
          totalRow={quotationTotalRow(lines)}
          height={300}
        />
      </Form>

      <div className="voucher-footer">
        <div />
        <div className="po-totals">
          {total('Tiền hàng', totals.goodsAmount)}
          {total('Tiền chiết khấu', totals.discountAmount)}
          {total('Tiền thuế GTGT', totals.vatAmount)}
          {total('Tổng tiền', totals.payableAmount)}
        </div>
      </div>

      {/* Đặt ngoài Form để không bị khóa theo chế độ xem. */}
      {itemModal}
      {addingCustomer && (
        <CustomerFormModal
          onClose={() => setAddingCustomer(false)}
          onSaved={(customer) => {
            form.setFieldsValue({ customerId: customer.id });
            void fillCustomer(customer);
          }}
        />
      )}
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

/** Ô chọn mã khách hàng. */
function CustomerPicker({
  value,
  onChange,
  onPicked,
  ...props
}: {
  value?: string;
  onChange?: (value: string | null) => void;
  onPicked: (value: string | null) => void;
  rows: AccountObject[];
  disabled: boolean;
  onAdd: () => void;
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
