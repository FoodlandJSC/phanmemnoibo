import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  AuditOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  FormOutlined,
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
import type { ColDef } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  computeVoucherLine,
  computeVoucherTotals,
  createEmptyVoucherLine,
  PURCHASE_VOUCHER_TYPE_LABEL,
  SHIPPING_PAYEE_LABEL,
  uid,
  type AccountObject,
  type OpenOrderLine,
  type PurchaseCostBasis,
  type PurchaseCostLink,
  type PurchaseVoucher,
  type PurchaseVoucherInput,
  type PurchaseVoucherLine,
  type PurchaseVoucherType,
  type ShippingPayee,
} from '@foodland/shared';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { PaymentTermSelect } from '@/features/catalog/payment-terms';
import {
  SupplierFormModal,
  supplierLookupColumns,
  useSuppliers,
} from '@/features/catalog/suppliers';
import { useWarehouses } from '@/features/catalog/warehouses';
import { AllocateModal, useUnallocateAction } from '@/features/inventory/waiting';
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
  Radio,
  Select,
  Spin,
  Tabs,
  Toolbar,
  useAppApi,
  type ToolbarAction,
} from '@/shared/ui';
import { purchaseVouchersApi } from '../api/purchaseVouchersApi';
import {
  goodsColumns,
  statisticColumns,
  taxColumns,
  voucherTotalRow,
  type VoucherLineRow,
} from '../config/lineColumns';
import {
  useDeletePurchaseVoucher,
  useOpenOrderLines,
  useSavePurchaseVoucher,
} from '../hooks/usePurchaseVouchers';
import { CostTab } from './CostTab';
import { PickOrderModal } from './PickOrderModal';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type VoucherFormMode = 'view' | 'edit' | 'create';

type DateField = 'postingDate' | 'voucherDate' | 'cashPostingDate' | 'cashDate';

type FormValues = Omit<
  PurchaseVoucherInput,
  'lines' | DateField | 'invoiceDate' | 'dueDate' | 'supplierId'
> &
  Record<DateField, Dayjs> & {
    supplierId?: string;
    invoiceDate: Dayjs | null;
    dueDate: Dayjs | null;
  };

const getId = (s: AccountObject) => s.id;
const getCode = (s: AccountObject) => s.code;

/** [GIẢ ĐỊNH] Ảnh chỉ thấy "Tiền mặt" và "Nhận kèm hóa đơn". */
const PAYMENT_OPTIONS = [
  { value: 'cash', label: 'Tiền mặt' },
  { value: 'transfer', label: 'Chuyển khoản' },
];
const INVOICE_OPTIONS = [
  { value: 'attached', label: 'Nhận kèm hóa đơn' },
  { value: 'none', label: 'Không kèm hóa đơn' },
];
const SHIPPING_PAYEE_OPTIONS = Object.entries(SHIPPING_PAYEE_LABEL).map(([value, label]) => ({ value, label }));
const TYPE_OPTIONS = Object.entries(PURCHASE_VOUCHER_TYPE_LABEL).map(([value, label]) => ({
  value,
  label,
}));


interface VoucherFormModalProps {
  mode: VoucherFormMode;
  record?: PurchaseVoucher;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: VoucherFormMode) => void;
  onClose: () => void;
}

function VoucherFormModalView(props: VoucherFormModalProps & { loading: boolean }) {
  // Đổi key để dựng lại form khi chuyển chứng từ, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  // Giữ ở ngoài form vì form được dựng lại sau khi lưu.
  const [allocating, setAllocating] = useState<string | null>(null);
  const stopAllocating = useCallback(() => setAllocating(null), []);
  const waiting = props.mode !== 'create' && (props.loading || !props.record);
  return (
    <>
      <Modal
        open
        width="min(1500px, 97vw)"
        footer={null}
        closable={false}
        maskClosable={false}
        style={{ top: 8 }}
      >
        {waiting ? (
          <Spin />
        ) : (
          <VoucherForm
            key={`${props.mode === 'create' ? 'new' : props.record?.id}-${round}`}
            {...props}
            record={props.mode === 'create' ? undefined : props.record}
            onReset={() => setRound((n) => n + 1)}
            onSaved={setAllocating}
          />
        )}
      </Modal>
      {allocating && <AllocateModal receiptNo={allocating} onClose={stopAllocating} />}
    </>
  );
}

export const VoucherFormModal = withAccess(['purchaseVouchers'], VoucherFormModalView);

function initialValues(record?: PurchaseVoucher): Partial<FormValues> {
  const today = dayjs();
  const day = (iso: string | undefined) => (iso ? dayjs(iso) : today);
  return {
    type: record?.type ?? 'stock',
    isPaid: record?.isPaid ?? false,
    paymentMethod: record?.paymentMethod ?? 'cash',
    invoiceMode: record?.invoiceMode ?? 'attached',
    voucherNo: record?.voucherNo ?? '',
    cashNo: record?.cashNo ?? '',
    postingDate: day(record?.postingDate),
    voucherDate: day(record?.voucherDate),
    cashPostingDate: day(record?.cashPostingDate),
    cashDate: day(record?.cashDate),
    supplierId: record?.supplierId,
    supplierCode: record?.supplierCode ?? '',
    supplierName: record?.supplierName ?? '',
    supplierAddress: record?.supplierAddress ?? '',
    supplierTaxCode: record?.supplierTaxCode ?? '',
    deliverer: record?.deliverer ?? '',
    description: record?.description ?? '',
    buyerId: record?.buyerId ?? null,
    attached: record?.attached ?? '',
    receiver: record?.receiver ?? '',
    payReason: record?.payReason ?? 'Chi tiền mua hàng',
    invoiceForm: record?.invoiceForm ?? '',
    invoiceSeries: record?.invoiceSeries ?? '',
    invoiceNo: record?.invoiceNo ?? '',
    invoiceDate: record ? (record.invoiceDate ? dayjs(record.invoiceDate) : null) : today,
    paymentTerm: record?.paymentTerm ?? null,
    creditDays: record?.creditDays ?? null,
    dueDate: record?.dueDate ? dayjs(record.dueDate) : null,
    currencyCode: record?.currencyCode ?? 'VND',
    exchangeRate: record?.exchangeRate ?? 1,
    // Chứng từ mới để trống để người lập phải tự nhập, không có phí thì gõ 0.
    shippingFee: record ? (record.shippingFee ?? 0) : undefined,
    shippingPayee: record?.shippingPayee ?? 'supplier',
  };
}

function VoucherForm({
  mode,
  record,
  ids,
  onNavigate,
  onModeChange,
  onClose,
  onReset,
  onSaved,
}: VoucherFormModalProps & { onReset: () => void; onSaved: (receiptNo: string) => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const suppliers = useSuppliers();
  const items = useItems();
  const warehouses = useWarehouses();
  const save = useSavePurchaseVoucher();
  const remove = useDeletePurchaseVoucher();
  const unallocateAction = useUnallocateAction(record?.type === 'stock' ? record.voucherNo : undefined, mode !== 'view');
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record));
  const [lines, setLines] = useState<PurchaseVoucherLine[]>(record?.lines ?? []);
  const [costLinks, setCostLinks] = useState<PurchaseCostLink[]>(record?.costLinks ?? []);
  const [costBasis, setCostBasis] = useState<PurchaseCostBasis>(record?.costBasis ?? 'value');
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [pickingOrder, setPickingOrder] = useState(false);

  useEffect(() => {
    if (record) return;
    void purchaseVouchersApi.nextNumbers().then((numbers) => form.setFieldsValue(numbers));
  }, [record, form]);

  // preserve: đọc được cả trường nằm ở tab đang không hiển thị.
  const watched = { form, preserve: true };
  const type = (Form.useWatch('type', watched) ?? initial.type) as PurchaseVoucherType;
  const isPaid = Form.useWatch('isPaid', watched) ?? initial.isPaid ?? false;
  const invoiceMode = Form.useWatch('invoiceMode', watched) ?? initial.invoiceMode;
  const supplierId = Form.useWatch('supplierId', watched) ?? initial.supplierId;
  const openLines = useOpenOrderLines(supplierId, !readOnly);

  const { addItem, itemModal } = useQuickAddItem(items.data, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );
  const columnOptions = useMemo(
    () => ({
      type,
      editable: !readOnly,
      items: (items.data ?? []).filter((i) => i.isActive),
      onAddItem: addItem,
      warehouseCodes: (warehouses.data ?? []).map((w) => w.code),
    }),
    [type, readOnly, items.data, warehouses.data, addItem],
  );
  const goods = useMemo(() => goodsColumns(columnOptions), [columnOptions]);
  const tax = useMemo(() => taxColumns(columnOptions), [columnOptions]);
  const statistics = useMemo(() => statisticColumns(columnOptions), [columnOptions]);
  const watchedFee = Form.useWatch('shippingFee', watched) as number | null | undefined;
  // Xóa trắng ô (null) thì tính 0, không lấy lại số đã lưu.
  const shippingFee = (watchedFee === undefined ? initial.shippingFee : watchedFee) ?? 0;
  const shippingPayee = (Form.useWatch('shippingPayee', watched) ?? initial.shippingPayee ?? 'supplier') as ShippingPayee;
  const costed = useMemo(() => lines.map(computeVoucherLine), [lines]);
  const totals = computeVoucherTotals(costed, shippingPayee, shippingFee);
  const costTotal = costLinks.reduce((sum, l) => sum + l.amount, 0);
  const supplierOptions = useMemo(() => (suppliers.data ?? []).map((x) => ({ value: x.id, label: `${x.code} - ${x.name}` })), [suppliers.data]);

  const handleLinesChange = (next: VoucherLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        let row: PurchaseVoucherLine = line;
        if (edited.field === 'itemCode') {
          const item = items.data?.find((i) => i.code === line.itemCode);
          if (item) {
            row = {
              ...row,
              itemId: item.id,
              itemName: item.name,
              unit: item.unit,
              unitPrice: item.purchasePrice,
              vatRate: item.vatRate ?? 0,
              warehouseCode: item.warehouseCode ?? row.warehouseCode,
              debitAccount: type === 'stock' ? item.inventoryAccount : item.expenseAccount,
              // Chọn hàng khác thì không còn thuộc dòng đơn mua cũ.
              purchaseOrderLineId: null,
              purchaseOrderNo: '',
            };
          }
        }
        return computeVoucherLine(row);
      }),
    );
  };

  const creditAccount = () => (form.getFieldValue('isPaid') ? '1111' : '331');
  const createLine = (): VoucherLineRow => ({
    ...createEmptyVoucherLine(),
    creditAccount: creditAccount(),
  });

  const addOrderLines = (picked: OpenOrderLine[]) => {
    setLines((current) => {
      const used = new Set(current.map((l) => l.purchaseOrderLineId));
      const added = picked
        .filter((p) => !used.has(p.id))
        .map((p) => {
          const item = items.data?.find((i) => i.code === p.itemCode);
          return computeVoucherLine({
            ...createEmptyVoucherLine(),
            id: uid(),
            itemId: item?.id ?? '',
            itemCode: p.itemCode,
            itemName: p.itemName,
            unit: p.unit,
            warehouseCode: p.warehouseCode,
            debitAccount: (type === 'stock' ? item?.inventoryAccount : item?.expenseAccount) ?? '',
            creditAccount: creditAccount(),
            quantity: p.quantity,
            unitPrice: p.unitPrice,
            discountRate: p.discountRate,
            vatRate: p.vatRate,
            purchaseOrderLineId: p.id,
            purchaseOrderNo: p.orderNo,
          });
        });
      return [...current.filter((l) => l.itemCode), ...added];
    });
  };

  const fillSupplier = (supplier: AccountObject | undefined) => {
    form.setFieldsValue({
      supplierCode: supplier?.code ?? '',
      supplierName: supplier?.name ?? '',
      supplierAddress: supplier?.address ?? '',
      supplierTaxCode: supplier?.taxCode ?? '',
    });
    if (supplier?.paymentTerm) {
      form.setFieldsValue({ paymentTerm: supplier.paymentTerm, creditDays: supplier.creditDays });
      updateDueDate(supplier.creditDays);
    }
    if (supplier?.buyerId) form.setFieldsValue({ buyerId: supplier.buyerId });
    // Đổi nhà cung cấp thì bỏ các dòng đã lấy từ đơn mua của nhà cung cấp cũ.
    setLines((current) => current.filter((l) => !l.purchaseOrderLineId));
  };

  /** Tham chiếu trước khi chọn nhà cung cấp thì lấy nhà cung cấp của đơn vừa chọn. */
  const pickOrderLines = (picked: OpenOrderLine[]) => {
    if (!supplierId && picked[0]) {
      const id = picked[0].supplierId;
      form.setFieldsValue({ supplierId: id });
      fillSupplier(suppliers.data?.find((s) => s.id === id));
    }
    addOrderLines(picked);
  };

  const updateDueDate = (days: number | null | undefined) => {
    const date = form.getFieldValue('voucherDate') as Dayjs | undefined;
    form.setFieldsValue({
      dueDate: days === null || days === undefined || !date ? null : date.add(days, 'day'),
    });
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const supplier = suppliers.data?.find((s) => s.id === values.supplierId);
    if (!supplier) {
      message.error('Vui lòng chọn nhà cung cấp.');
      return;
    }
    // Các ô đánh dấu * không được để trống.
    if (!values.buyerId) {
      message.error('Chọn NV mua hàng.');
      return;
    }
    if (values.type === 'stock' && !(values.deliverer ?? '').trim()) {
      message.error('Nhập người giao hàng.');
      return;
    }
    if (!values.isPaid) {
      if (!values.paymentTerm) {
        message.error('Chọn điều khoản thanh toán.');
        return;
      }
      if (values.creditDays === null || values.creditDays === undefined) {
        message.error('Nhập số ngày được nợ.');
        return;
      }
      if (!values.dueDate) {
        message.error('Nhập hạn thanh toán.');
        return;
      }
    }
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) {
      message.error('Chứng từ cần có ít nhất một dòng hàng.');
      return;
    }
    if (filled.some((l) => !(l.quantity > 0))) {
      message.error('Số lượng của các dòng hàng phải lớn hơn 0.');
      return;
    }
    if (values.shippingFee === undefined || values.shippingFee === null) {
      message.error('Nhập phí vận chuyển của chứng từ, không có phí thì nhập 0.');
      return;
    }
    const number = values.isPaid && values.type === 'direct' ? values.cashNo : values.voucherNo;
    if (!number.trim()) {
      message.error('Nhập số chứng từ.');
      return;
    }
    const iso = (date: Dayjs | null | undefined) => (date ? date.format(ISO_DATE) : null);
    const input: PurchaseVoucherInput = {
      ...values,
      voucherNo: values.voucherNo.trim(),
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: values.supplierName.trim() || supplier.name,
      buyerId: values.buyerId ?? null,
      paymentTerm: values.isPaid ? null : (values.paymentTerm ?? null),
      creditDays: values.isPaid ? null : (values.creditDays ?? null),
      dueDate: values.isPaid ? null : iso(values.dueDate),
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      cashPostingDate: values.cashPostingDate.format(ISO_DATE),
      cashDate: values.cashDate.format(ISO_DATE),
      invoiceDate: iso(values.invoiceDate),
      cashNo: values.isPaid ? values.cashNo : '',
      shippingFee: values.shippingFee,
      costLinks: values.type === 'stock' ? costLinks : [],
      costBasis,
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu chứng từ mua hàng.');
      if (saved.type === 'stock') onSaved(saved.voucherNo);
      onNavigate(saved.id);
      onModeChange('view');
      onReset();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được chứng từ.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa chứng từ mua hàng',
      content: `Bạn có chắc muốn xóa chứng từ ${record.voucherNo} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(record.id);
          message.success('Đã xóa chứng từ.');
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
    {
      key: 'prev',
      label: 'Trước',
      icon: <ArrowLeftOutlined />,
      disabled: editing || index <= 0,
      onClick: () => onNavigate(ids[index - 1]!),
    },
    {
      key: 'next',
      label: 'Sau',
      icon: <ArrowRightOutlined />,
      disabled: editing || index < 0 || index >= ids.length - 1,
      onClick: () => onNavigate(ids[index + 1]!),
    },
    {
      key: 'add',
      label: 'Thêm',
      icon: <PlusOutlined />,
      disabled: editing,
      onClick: () => onModeChange('create'),
    },
    {
      key: 'edit',
      label: 'Sửa',
      icon: <EditOutlined />,
      disabled: editing,
      onClick: () => onModeChange('edit'),
    },
    {
      key: 'quick-edit',
      label: 'Sửa nhanh',
      icon: <FormOutlined />,
      disabled: editing,
      onClick: notReady,
    },
    {
      key: 'save',
      label: 'Cất',
      icon: <SaveOutlined />,
      disabled: readOnly || save.isPending,
      onClick: () => void submit(),
    },
    {
      key: 'delete',
      label: 'Xóa',
      icon: <DeleteOutlined />,
      disabled: editing || !record,
      onClick: handleDelete,
    },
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
    {
      key: 'invoice',
      label: 'Nhận HĐ',
      icon: <FileDoneOutlined />,
      disabled: editing,
      onClick: notReady,
    },
    unallocateAction,
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: onReset },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    {
      key: 'send',
      label: 'Gửi email, Zalo',
      icon: <MailOutlined />,
      disabled: editing,
      onClick: notReady,
    },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const supplierRows = (suppliers.data ?? []).filter((s) => s.isActive || s.id === supplierId);
  const date = <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />;

  const supplierField = (
    <Form.Item label="Nhà cung cấp" required>
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="supplierId" noStyle>
            <SupplierPicker
              rows={supplierRows}
              disabled={readOnly}
              onAdd={() => setAddingSupplier(true)}
              onPicked={(id) => fillSupplier(suppliers.data?.find((s) => s.id === id))}
            />
          </Form.Item>
        </div>
        <Form.Item name="supplierName" noStyle>
          <Input aria-label="Tên nhà cung cấp" />
        </Form.Item>
      </div>
    </Form.Item>
  );

  const orderNos = [...new Set(lines.map((l) => l.purchaseOrderNo).filter(Boolean))];
  const reference = (
    <Form.Item label="Tham chiếu">
      <span className="po-refs">{orderNos.join(', ')}</span>
      <Button
        size="small"
        icon={<SearchOutlined />}
        title="Chọn đơn mua hàng"
        disabled={readOnly}
        onClick={() => setPickingOrder(true)}
      />
      <span className="po-refs-linked"><LinkedDocs kind="purchaseVoucher" id={record?.id} /></span>
    </Form.Item>
  );
  const buyer = (
    <Form.Item name="buyerId" label="NV mua hàng" required>
      <EmployeeSelect disabled={readOnly} />
    </Form.Item>
  );
  const attached = (
    <Form.Item name="attached" label="Kèm theo">
      <Input suffix="chứng từ gốc" />
    </Form.Item>
  );

  const box = (
    title: string,
    children: React.ReactNode,
    side: React.ReactNode,
    sideTitle = 'Chứng từ',
  ) => (
    <div className="po-header voucher-head">
      <fieldset className="po-box">
        <legend>{title}</legend>
        {children}
      </fieldset>
      <fieldset className="po-box">
        <legend>{sideTitle}</legend>
        {side}
      </fieldset>
    </div>
  );

  const documentBox = (numberName: 'voucherNo' | 'cashNo', numberLabel: string) => {
    const cash = numberName === 'cashNo';
    return (
      <>
        <Form.Item name={cash ? 'cashPostingDate' : 'postingDate'} label="Ngày hạch toán">
          {date}
        </Form.Item>
        <Form.Item name={cash ? 'cashDate' : 'voucherDate'} label="Ngày chứng từ">
          {date}
        </Form.Item>
        <Form.Item name={numberName} label={numberLabel}>
          <Input />
        </Form.Item>
      </>
    );
  };

  const goodsReceiptTab = box(
    'Thông tin chung',
    <>
      {supplierField}
      <Form.Item name="deliverer" label="Người giao hàng" required>
        <Input />
      </Form.Item>
      <Form.Item name="description" label="Diễn giải">
        <Input />
      </Form.Item>
      <div className="po-row">
        {buyer}
        {attached}
      </div>
      {reference}
    </>,
    documentBox('voucherNo', 'Số phiếu nhập'),
  );

  const debtTab = box(
    'Thông tin chung',
    <>
      {supplierField}
      <Form.Item name="description" label="Diễn giải">
        <Input />
      </Form.Item>
      {buyer}
      {reference}
    </>,
    documentBox('voucherNo', 'Số chứng từ'),
  );

  const cashTab = box(
    'Thông tin chung',
    <>
      {supplierField}
      <Form.Item name="receiver" label="Người nhận">
        <Input />
      </Form.Item>
      <Form.Item name="supplierAddress" label="Địa chỉ">
        <Input />
      </Form.Item>
      <Form.Item name="payReason" label="Lý do chi">
        <Input />
      </Form.Item>
      {type === 'direct' ? (
        <>
          <div className="po-row">
            {buyer}
            {attached}
          </div>
          {reference}
        </>
      ) : (
        attached
      )}
    </>,
    documentBox('cashNo', 'Số chứng từ'),
  );

  const invoiceTab = box(
    'Thông tin chung',
    <>
      {supplierField}
      <Form.Item name="supplierAddress" label="Địa chỉ">
        <Input />
      </Form.Item>
      <Form.Item name="supplierTaxCode" label="Mã số thuế">
        <Input />
      </Form.Item>
      {reference}
    </>,
    <>
      <Form.Item name="invoiceForm" label="Mẫu số HĐ">
        <Input />
      </Form.Item>
      <Form.Item name="invoiceSeries" label="Ký hiệu HĐ">
        <Input />
      </Form.Item>
      <Form.Item name="invoiceNo" label="Số hóa đơn">
        <Input />
      </Form.Item>
      <Form.Item name="invoiceDate" label="Ngày hóa đơn">
        <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
      </Form.Item>
    </>,
    'Hóa đơn',
  );

  const headerTabs = [
    ...(type === 'stock'
      ? [{ key: 'receipt', label: 'Phiếu nhập', children: goodsReceiptTab }]
      : []),
    ...(type === 'direct' && !isPaid
      ? [{ key: 'debt', label: 'Chứng từ ghi nợ', children: debtTab }]
      : []),
    ...(isPaid ? [{ key: 'cash', label: 'Phiếu chi', children: cashTab }] : []),
    ...(invoiceMode === 'attached'
      ? [{ key: 'invoice', label: 'Hóa đơn', children: invoiceTab }]
      : []),
  ];

  const lineGrid = (columns: ColDef<VoucherLineRow>[]) => (
    <EditableListGrid<VoucherLineRow>
      rows={costed}
      columns={columns}
      createRow={createLine}
      onChange={handleLinesChange}
      readOnly={readOnly}
      totalRow={voucherTotalRow(costed)}
      height={230}
    />
  );

  const costTab = (
    <CostTab
      links={costLinks}
      basis={costBasis}
      onLinks={setCostLinks}
      onBasis={setCostBasis}
      readOnly={readOnly}
      enabled={type === 'stock'}
      {...(record ? { voucherId: record.id } : {})}
      supplierOptions={supplierOptions}
    />
  );

  const lineTabs = [
    { key: 'goods', label: '1. Hàng tiền', children: lineGrid(goods) },
    { key: 'tax', label: '2. Thuế', children: lineGrid(tax) },
    ...(type === 'direct'
      ? [{ key: 'statistics', label: '3. Thống kê', children: lineGrid(statistics) }]
      : []),
    { key: 'costs', label: type === 'direct' ? '4. Chi phí' : '3. Chi phí', children: costTab },
  ];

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
        onValuesChange={(changed: Partial<FormValues>) => {
          if ('isPaid' in changed) {
            const account = changed.isPaid ? '1111' : '331';
            setLines((current) => current.map((l) => ({ ...l, creditAccount: account })));
          }
          if ('creditDays' in changed || 'voucherDate' in changed) {
            updateDueDate(form.getFieldValue('creditDays') as number | null);
          }
        }}
      >
        <div className="voucher-title">
          <h2>Chứng từ mua hàng</h2>
          <Form.Item name="type" noStyle>
            {/* [GIẢ ĐỊNH] Chỉ đổi loại khi đang thêm mới. */}
            <Select options={TYPE_OPTIONS} style={{ width: 280 }} disabled={mode !== 'create'} />
          </Form.Item>
        </div>
        <div className="voucher-payment">
          <Form.Item name="isPaid" noStyle>
            <Radio.Group
              options={[
                { value: false, label: 'Chưa thanh toán' },
                { value: true, label: 'Thanh toán ngay' },
              ]}
            />
          </Form.Item>
          <Form.Item name="paymentMethod" noStyle>
            <Select
              options={PAYMENT_OPTIONS}
              style={{ width: 150 }}
              disabled={readOnly || !isPaid}
            />
          </Form.Item>
          <Form.Item name="invoiceMode" noStyle>
            <Select options={INVOICE_OPTIONS} style={{ width: 180 }} />
          </Form.Item>
          <div className="toolbar-spacer" />
          <Button size="small" onClick={notReady}>
            KT tình trạng hoạt động DN
          </Button>
        </div>

        <Tabs key={`${type}-${isPaid}`} size="small" destroyOnHidden items={headerTabs} />

        {!isPaid && (
          <div className="voucher-terms">
            <Form.Item name="paymentTerm" label="Điều khoản TT" labelCol={{ flex: '96px' }} required>
              <PaymentTermSelect
                disabled={readOnly}
                onPicked={(term) => {
                  form.setFieldsValue({ creditDays: term?.creditDays ?? null });
                  updateDueDate(term?.creditDays);
                }}
              />
            </Form.Item>
            <Form.Item name="creditDays" label="Số ngày được nợ" labelCol={{ flex: '112px' }} required>
              <InputNumber min={0} precision={0} suffix="ngày" />
            </Form.Item>
            <Form.Item name="dueDate" label="Hạn thanh toán" labelCol={{ flex: '104px' }} required>
              <DatePicker format="DD/MM/YYYY" />
            </Form.Item>
            <Button size="small" onClick={notReady}>
              Thêm nhắc việc...
            </Button>
          </div>
        )}

        <div className="voucher-shipping">
          <label htmlFor="shippingFee">
            {!readOnly && <span className="voucher-shipping-required">* </span>}Phí vận chuyển:
          </label>
          {readOnly ? (
            <>
              <b className="voucher-shipping-value">{fmtNumber(shippingFee)} VNĐ</b>
              <span>{SHIPPING_PAYEE_LABEL[shippingPayee]}</span>
            </>
          ) : (
            <>
              <Form.Item name="shippingFee" noStyle>
                <InputNumber<number>
                  min={0}
                  precision={0}
                  size="middle"
                  style={{ width: 180 }}
                  placeholder="Không có phí thì nhập 0"
                  formatter={(value) => (value === undefined || value === null || `${value}` === '' ? '' : fmtNumber(Number(value)))}
                  parser={(text) => {
                    const digits = (text ?? '').replace(/\D/g, '');
                    return digits === '' ? (null as unknown as number) : Number(digits);
                  }}
                />
              </Form.Item>
              <Form.Item name="shippingPayee" noStyle>
                <Select options={SHIPPING_PAYEE_OPTIONS} size="middle" style={{ width: 190 }} />
              </Form.Item>
            </>
          )}
        </div>

        <Tabs
          size="small"
          items={lineTabs}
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
          <Button size="small" onClick={notReady}>
            Phân bổ chiết khấu...
          </Button>
          <Button size="small" onClick={notReady}>
            Xem công nợ
          </Button>
        </div>
        <div className="po-totals po-totals-stacked">
          {total('Tổng tiền hàng', totals.goodsAmount)}
          {total('Tiền chiết khấu', totals.discountAmount)}
          {total('Tiền thuế GTGT', totals.vatAmount)}
          {total(type === 'stock' ? 'Giá trị nhập kho' : 'Tổng giá trị', totals.stockValue)}
          {total('Phí vận chuyển', totals.shippingAmount)}
          {type === 'stock' && total('Chi phí mua hàng', costTotal)}
          {total('Tổng tiền thanh toán', totals.totalAmount)}
          {shippingPayee === 'carrier' && shippingFee > 0 && total('Trong đó trả bên vận chuyển', totals.totalAmount - totals.payableAmount)}
        </div>
      </div>

      {itemModal}
      {addingSupplier && (
        <SupplierFormModal
          onClose={() => setAddingSupplier(false)}
          onSaved={(supplier) => {
            form.setFieldsValue({ supplierId: supplier.id });
            fillSupplier(supplier);
          }}
        />
      )}
      {pickingOrder && (
        <PickOrderModal
          lines={(openLines.data ?? []).filter(
            (o) => !lines.some((l) => l.purchaseOrderLineId === o.id),
          )}
          loading={openLines.isLoading}
          onPick={pickOrderLines}
          onClose={() => setPickingOrder(false)}
        />
      )}
    </>
  );
}

/** Ô chọn mã nhà cung cấp. */
function SupplierPicker({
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
      columns={supplierLookupColumns}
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
