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
  computeSalesOrderLine,
  computeSalesOrderTotals,
  createEmptySalesOrderLine,
  orderLineFromQuotation,
  resolveSalesOrderStatus,
  salePriceOf,
  SALES_ORDER_STATUS_LABEL,
  splitReferences,
  uid,
  type AccountObject,
  type QuoteSourceLine,
  type SalesOrder,
  type SalesOrderInput,
  type SalesOrderLine,
  type SalesOrderManualStatus,
  type SalesOrderStatus,
} from '@foodland/shared';
import { CustomerFormModal, customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { PaymentTermSelect } from '@/features/catalog/payment-terms';
import { customerPricesApi, useCustomerPrices } from '@/features/sales/customer-prices';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import {
  AutoComplete,
  Button,
  Checkbox,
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
  type LookupColumn,
  type ToolbarAction,
} from '@/shared/ui';
import { salesOrdersApi } from '../api/salesOrdersApi';
import { salesOrderColumns, salesOrderTotalRow, type SalesOrderLineRow } from '../config/lineColumns';
import { useDeleteSalesOrder, useQuoteLines, useSalesOrder, useSaveSalesOrder } from '../hooks/useSalesOrders';
import { StockCheckModal } from './StockCheckModal';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type SalesOrderFormMode = 'view' | 'edit' | 'create';

type FormValues = Omit<SalesOrderInput, 'lines' | 'orderDate' | 'deliveryDate' | 'customerId' | 'manualStatus'> & {
  customerId?: string;
  orderDate: Dayjs;
  deliveryDate: Dayjs | null;
  status: SalesOrderStatus;
};

const getId = (c: AccountObject) => c.id;
const getCode = (c: AccountObject) => c.code;

type QuoteOption = Pick<QuoteSourceLine, 'quoteId' | 'quoteNo' | 'quoteDate' | 'customerName'>;
/** Danh sách xổ xuống của ô "Lập từ Báo giá". */
const quoteColumns: LookupColumn<QuoteOption>[] = [
  { title: 'Số báo giá', width: 120, render: (q) => q.quoteNo },
  { title: 'Ngày báo giá', width: 120, render: (q) => fmtDate(q.quoteDate) },
  { title: 'Khách hàng', width: 260, render: (q) => q.customerName },
];
/** "Lập từ Hợp đồng bán": chưa dùng hợp đồng bán nên danh sách luôn trống. */
const contractColumns: LookupColumn<QuoteOption>[] = [
  { title: 'Số hợp đồng', width: 120, render: () => '' },
  { title: 'Ngày ký', width: 100, render: () => '' },
  { title: 'Trích yếu', width: 160, render: () => '' },
  { title: 'Khách hàng', width: 200, render: () => '' },
];
const SOURCE_OPTIONS = [
  { value: 'quote', label: 'Lập từ Báo giá' },
  { value: 'contract', label: 'Lập từ Hợp đồng bán' },
];
const getQuoteId = (q: QuoteOption) => q.quoteId;
const getQuoteNo = (q: QuoteOption) => q.quoteNo;

interface SalesOrderFormModalProps {
  mode: SalesOrderFormMode;
  id: string | null;
  /** Nhân bản từ đơn này. */
  draft?: SalesOrder;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: SalesOrderFormMode) => void;
  onClose: () => void;
}

function SalesOrderFormModalView(props: SalesOrderFormModalProps) {
  // Đổi key để dựng lại form khi chuyển đơn, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const order = useSalesOrder(creating ? null : props.id);
  const waiting = !creating && (order.isFetching || !order.data);
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <SalesOrderForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : order.data}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const SalesOrderFormModal = withAccess(['salesOrders'], SalesOrderFormModalView);

function initialValues(source?: SalesOrder, copying = false): Partial<FormValues> {
  const today = dayjs();
  return {
    orderNo: copying ? '' : (source?.orderNo ?? ''),
    orderDate: source && !copying ? dayjs(source.orderDate) : today,
    deliveryDate: source?.deliveryDate && !copying ? dayjs(source.deliveryDate) : null,
    status: copying ? 'pending' : (source?.status ?? 'pending'),
    customerId: source?.customerId,
    customerCode: source?.customerCode ?? '',
    customerName: source?.customerName ?? '',
    address: source?.address ?? '',
    taxCode: source?.taxCode ?? '',
    receiverName: source?.receiverName ?? '',
    description: source?.description ?? '',
    salesPersonId: source?.salesPersonId ?? null,
    paymentTerm: source?.paymentTerm ?? null,
    creditDays: source?.creditDays ?? null,
    referenceNote: copying ? '' : (source?.referenceNote ?? ''),
    quotationId: copying ? null : (source?.quotationId ?? null),
    calcCost: source?.calcCost ?? false,
    deliveryPlace: source?.deliveryPlace ?? '',
    otherTerms: source?.otherTerms ?? '',
    currencyCode: source?.currencyCode ?? 'VND',
    exchangeRate: source?.exchangeRate ?? 1,
  };
}

function SalesOrderForm({
  mode,
  record,
  draft,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: SalesOrderFormModalProps & { record?: SalesOrder; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const customers = useCustomers();
  const items = useItems();
  const save = useSaveSalesOrder();
  const remove = useDeleteSalesOrder();
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record ?? draft, !record && Boolean(draft)));
  // Nhân bản: dòng mới, chưa giao gì.
  const [lines, setLines] = useState<SalesOrderLine[]>(
    () => record?.lines ?? draft?.lines.map((l) => ({ ...l, id: uid(), deliveredQuantity: 0 })) ?? [],
  );
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [pickingReference, setPickingReference] = useState(false);
  const [checkingStock, setCheckingStock] = useState(false);
  const [sourceMode, setSourceMode] = useState<'quote' | 'contract'>('quote');

  useEffect(() => {
    if (record) return;
    void salesOrdersApi.nextNo().then((orderNo) => form.setFieldsValue({ orderNo }));
  }, [record, form]);

  const watched = { form, preserve: true };
  const customerId = Form.useWatch('customerId', watched) ?? initial.customerId;
  const referenceNote = Form.useWatch('referenceNote', watched) ?? initial.referenceNote ?? '';
  const references = splitReferences(referenceNote);
  const prices = useCustomerPrices(readOnly ? null : customerId);
  const quoteLines = useQuoteLines(!readOnly);

  const applyItem = (line: SalesOrderLine, code: string): SalesOrderLine => {
    const item = items.data?.find((i) => i.code === code);
    if (!item) return line;
    return {
      ...line,
      itemId: item.id,
      itemCode: item.code,
      itemName: item.name,
      unit: item.unit,
      warehouseCode: item.warehouseCode ?? line.warehouseCode,
      unitPrice: salePriceOf(item, prices.data),
      vatRate: item.vatRate ?? 0,
    };
  };

  const handleLinesChange = (next: SalesOrderLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        let row: SalesOrderLine = line;
        if (edited.field === 'itemCode') row = applyItem(row, line.itemCode);
        // Bỏ tích khuyến mại thì lấy lại giá bán.
        if (edited.field === 'isPromotion' && !row.isPromotion) {
          const item = items.data?.find((i) => i.id === row.itemId);
          if (item) row = { ...row, unitPrice: salePriceOf(item, prices.data) };
        }
        return computeSalesOrderLine(row);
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
    () => salesOrderColumns({ editable: !readOnly, items: (items.data ?? []).filter((i) => i.isActive), onAddItem: addItem }),
    [readOnly, items.data, addItem],
  );
  const totals = computeSalesOrderTotals(lines);
  const createLine = (): SalesOrderLineRow => ({ ...createEmptySalesOrderLine(), deliveredQuantity: 0 });

  /** Tình trạng: mức tự tính theo số đã giao, cộng mức người bán tự đặt. */
  const autoStatus = resolveSalesOrderStatus(null, lines);
  const statusChoices: SalesOrderStatus[] =
    autoStatus === 'completed' ? ['completed', 'cancelled'] : [autoStatus, 'inProgress', 'completed', 'cancelled'];
  const statusOptions = [...new Set(statusChoices)].map((value) => ({ value, label: SALES_ORDER_STATUS_LABEL[value] }));

  /** Giá bán theo từng khách nên đổi khách thì lấy lại giá cho các dòng đã nhập. */
  const fillCustomer = async (customer: AccountObject | undefined) => {
    form.setFieldsValue({
      customerCode: customer?.code ?? '',
      customerName: customer?.name ?? '',
      address: customer?.address ?? '',
      taxCode: customer?.taxCode ?? '',
      receiverName: customer?.contactName ?? '',
      salesPersonId: customer?.salesPersonId ?? form.getFieldValue('salesPersonId') ?? null,
      paymentTerm: customer?.paymentTerm ?? null,
      creditDays: customer?.creditDays ?? null,
      deliveryPlace: customer?.deliveryPlaces[0]?.address ?? '',
    });
    if (!customer) return;
    const known = await customerPricesApi.list(customer.id);
    setLines((current) =>
      current.map((line) => {
        const item = items.data?.find((i) => i.id === line.itemId);
        return item ? computeSalesOrderLine({ ...line, unitPrice: salePriceOf(item, known) }) : line;
      }),
    );
  };

  /** Lập từ báo giá: lấy khách và các dòng của báo giá đó. */
  const fromQuote = (quoteId: string | null) => {
    const picked = (quoteLines.data ?? []).filter((l) => l.quoteId === quoteId);
    const first = picked[0];
    if (!first) return;
    const customer = customers.data?.find((c) => c.id === first.customerId);
    form.setFieldsValue({ customerId: first.customerId, quotationId: first.quoteId });
    void fillCustomer(customer);
    setLines(
      picked.map((l) => {
        const item = items.data?.find((i) => i.id === l.itemId);
        return { ...orderLineFromQuotation({ ...l, amount: 0, discountAmount: 0, vatAmount: 0 }, item?.warehouseCode ?? ''), deliveredQuantity: 0 };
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
    if (!values.orderNo.trim()) {
      message.error('Nhập số đơn hàng.');
      return;
    }
    if (!values.salesPersonId) {
      message.error('Chọn NV bán hàng.');
      return;
    }
    if (!values.paymentTerm) {
      message.error('Chọn điều khoản thanh toán.');
      return;
    }
    if (values.creditDays === null || values.creditDays === undefined) {
      message.error('Nhập số ngày được nợ.');
      return;
    }
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) {
      message.error('Đơn hàng cần có ít nhất một dòng hàng.');
      return;
    }
    if (filled.some((l) => !(l.quantity > 0))) {
      message.error('Số lượng của các dòng hàng phải lớn hơn 0.');
      return;
    }
    const { status, ...rest } = values;
    // Chọn đúng mức tự tính thì không lưu mức tự đặt.
    const manualStatus: SalesOrderManualStatus | null = status === resolveSalesOrderStatus(null, filled) ? null : (status as SalesOrderManualStatus);
    const input: SalesOrderInput = {
      ...rest,
      orderNo: values.orderNo.trim(),
      customerId: customer.id,
      customerCode: customer.code,
      customerName: values.customerName.trim() || customer.name,
      salesPersonId: values.salesPersonId ?? null,
      paymentTerm: values.paymentTerm ?? null,
      creditDays: values.creditDays ?? null,
      orderDate: values.orderDate.format(ISO_DATE),
      deliveryDate: values.deliveryDate ? values.deliveryDate.format(ISO_DATE) : null,
      manualStatus,
      lines: filled.map(({ deliveredQuantity: _delivered, ...line }) => line),
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu đơn đặt hàng.');
      onNavigate(saved.id);
      onModeChange('view');
      onReset();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được đơn đặt hàng.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa đơn đặt hàng',
      content: `Bạn có chắc muốn xóa đơn ${record.orderNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(record.id);
          message.success('Đã xóa đơn đặt hàng.');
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

  const customer = customers.data?.find((c) => c.id === customerId);
  const placeOptions = (customer?.deliveryPlaces ?? []).map((p) => ({ value: p.address }));
  const customerRows = (customers.data ?? []).filter((c) => c.isActive || c.id === customerId);
  const quoteOptions: QuoteOption[] = [
    ...new Map((quoteLines.data ?? []).map((l) => [l.quoteId, l] as const)).values(),
  ];
  const total = (label: string, value: number) => (
    <div className="po-total-item">
      <span className="po-total-label">{label}</span>
      <span className="po-total-value">{fmtNumber(value)}</span>
    </div>
  );

  const otherTab = (
    <div className="po-other">
      <Form.Item name="deliveryPlace" label="Địa điểm giao hàng">
        <AutoComplete options={placeOptions} disabled={readOnly} />
      </Form.Item>
      <Form.Item name="otherTerms" label="Điều khoản khác">
        <Input.TextArea rows={4} />
      </Form.Item>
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
          <h2>Đơn đặt hàng</h2>
          <div className="order-source">
            <Select size="small" style={{ width: 170 }} value={sourceMode} options={SOURCE_OPTIONS} disabled={readOnly} onChange={setSourceMode} />
            <LookupSelect<QuoteOption>
              rows={sourceMode === 'quote' ? quoteOptions : []}
              columns={sourceMode === 'quote' ? quoteColumns : contractColumns}
              getValue={getQuoteId}
              getLabel={getQuoteNo}
              value={null}
              placeholder={sourceMode === 'quote' ? 'Nhập số báo giá' : 'Nhập số hợp đồng'}
              loading={quoteLines.isFetching}
              disabled={readOnly}
              onChange={fromQuote}
            />
          </div>
        </div>
        <div className="po-header voucher-head order-head">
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
              <Form.Item name="receiverName" label="Người nhận hàng">
                <Input />
              </Form.Item>
            </div>
            <Form.Item name="description" label="Diễn giải">
              <Input />
            </Form.Item>
            <div className="po-row po-row-terms">
              <Form.Item name="salesPersonId" label="NV bán hàng" className="po-buyer" required>
                <EmployeeSelect disabled={readOnly} />
              </Form.Item>
              <Form.Item name="paymentTerm" label="Điều khoản TT" labelCol={{ flex: '96px' }} className="po-term" required>
                <PaymentTermSelect
                  disabled={readOnly}
                  onPicked={(term) => form.setFieldsValue({ creditDays: term?.creditDays ?? null })}
                />
              </Form.Item>
              <Form.Item name="creditDays" label="Số ngày được nợ" labelCol={{ flex: '112px' }} className="po-days" required>
                <InputNumber min={0} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </div>
            <Form.Item label="Tham chiếu">
              <span className="po-refs">{references.join(', ')}</span>
              <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
              <span className="po-refs-linked"><LinkedDocs kind="salesOrder" id={record?.id} /></span>
            </Form.Item>
          </fieldset>
          <fieldset className="po-box">
            <legend>Đơn hàng</legend>
            <Form.Item name="orderDate" label="Ngày đơn hàng">
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="orderNo" label="Số đơn hàng">
              <Input />
            </Form.Item>
            <Form.Item name="status" label="Tình trạng">
              <Select options={statusOptions} />
            </Form.Item>
            <Form.Item name="deliveryDate" label="Ngày giao hàng">
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="calcCost" valuePropName="checked" label=" ">
              <Checkbox>Tính giá thành</Checkbox>
            </Form.Item>
          </fieldset>
        </div>

        <Tabs
          size="small"
          items={[
            {
              key: 'lines',
              label: '1. Hàng tiền',
              forceRender: true,
              children: (
                <EditableListGrid<SalesOrderLineRow>
                  rows={lines}
                  columns={columns}
                  createRow={createLine}
                  onChange={handleLinesChange}
                  readOnly={readOnly}
                  totalRow={salesOrderTotalRow(lines)}
                  height={260}
                />
              ),
            },
            { key: 'other', label: '2. Khác', forceRender: true, children: otherTab },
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
      </Form>

      <div className="voucher-footer">
        <div className="voucher-footer-actions">
          <Button size="small" onClick={() => setCheckingStock(true)}>
            Xem SL tồn chưa đặt hàng
          </Button>
        </div>
        <div className="po-totals">
          {total('Tổng tiền hàng', totals.goodsAmount)}
          {total('Tổng chiết khấu', totals.discountAmount)}
          {total('Tiền thuế GTGT', totals.vatAmount)}
          {total('Tổng tiền thanh toán', totals.payableAmount)}
        </div>
      </div>

      {/* Đặt ngoài Form để không bị khóa theo chế độ xem. */}
      {itemModal}
      {checkingStock && <StockCheckModal lines={lines} onClose={() => setCheckingStock(false)} />}
      {addingCustomer && (
        <CustomerFormModal
          onClose={() => setAddingCustomer(false)}
          onSaved={(created) => {
            form.setFieldsValue({ customerId: created.id });
            void fillCustomer(created);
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
