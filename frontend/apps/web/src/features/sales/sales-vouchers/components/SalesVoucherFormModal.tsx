import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  AuditOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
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
  computeSalesLine,
  computeSalesTotals,
  createEmptySalesLine,
  isExportSale,
  isSalesIssued,
  SALES_TYPE_LABEL,
  salesPartnerLabel,
  salePriceOf,
  salesNumberOf,
  splitReferences,
  uid,
  type AccountObject,
  type ItemRow,
  type LotPick,
  type OpenSalesOrderLine,
  type QuoteSourceLine,
  type SalesType,
  type SalesVoucher,
  type SalesVoucherInput,
  type SalesVoucherLine,
} from '@foodland/shared';
import { CustomerFormModal, customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { useCustomerPrices } from '@/features/sales/customer-prices';
import { SalesSourceLookup, type SalesSourcePick } from '@/features/sales/sales-orders';
import { useSuppliers } from '@/features/catalog/suppliers';
import { PaymentTermSelect } from '@/features/catalog/payment-terms';
import { useWarehouses } from '@/features/catalog/warehouses';
import { LotPickerModal, lotPickerApi } from '@/features/inventory/lot-picker';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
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
  Radio,
  Select,
  Spin,
  Tabs,
  Toolbar,
  useAppApi,
  type ToolbarAction,
} from '@/shared/ui';
import { salesVouchersApi } from '../api/salesVouchersApi';
import {
  debitAccountOf,
  DESCRIPTIONS,
  initialValues,
  paymentTextOf,
  typeDefaults,
  withInvoiceNo,
  type SalesFormValues,
} from '../config/form';
import {
  costColumns,
  goodsColumns,
  salesTotalRow,
  statisticColumns,
  taxColumns,
  type SalesLineRow,
} from '../config/lineColumns';
import { useDeleteSalesVoucher, useSalesVoucher, useSaveSalesVoucher } from '../hooks/useSalesVouchers';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type SalesFormMode = 'view' | 'edit' | 'create';

const TYPE_OPTIONS = Object.entries(SALES_TYPE_LABEL).map(([value, label]) => ({ value: Number(value), label }));
const METHOD_OPTIONS = [
  { value: 'cash', label: 'Tiền mặt' },
  { value: 'transfer', label: 'Chuyển khoản' },
];

const getId = (c: AccountObject) => c.id;
const getCode = (c: AccountObject) => c.code;

const clearedLot = {
  lotId: null,
  receiptNo: '',
  unitCost: 0,
  lotNo: '',
  expiryDate: null,
} satisfies Partial<SalesVoucherLine>;

interface SalesVoucherFormModalProps {
  mode: SalesFormMode;
  /** null khi thêm mới. */
  id: string | null;
  /** Dữ liệu điền sẵn khi nhân bản. */
  draft?: SalesVoucher;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: SalesFormMode) => void;
  onClose: () => void;
}

function SalesVoucherFormModalView(props: SalesVoucherFormModalProps) {
  // Đổi key để dựng lại form khi chuyển chứng từ, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const voucher = useSalesVoucher(creating ? null : props.id);
  const items = useItems();
  const waiting = !items.data || (!creating && (voucher.isFetching || !voucher.data));
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <SalesVoucherForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : voucher.data}
          items={items.data!}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const SalesVoucherFormModal = withAccess(['salesVouchers'], SalesVoucherFormModalView);

function SalesVoucherForm({
  mode,
  record,
  draft,
  items,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: SalesVoucherFormModalProps & { record?: SalesVoucher; items: ItemRow[]; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<SalesFormValues>();
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const warehouses = useWarehouses();
  const save = useSaveSalesVoucher();
  const remove = useDeleteSalesVoucher();
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record, draft));
  const [lines, setLines] = useState<SalesVoucherLine[]>(
    () =>
      record?.lines ??
      // Nhân bản: lô phải chọn lại vì lô cũ có thể đã hết.
      draft?.lines.map((l) => computeSalesLine({ ...l, ...clearedLot, salesOrder: '', salesOrderLineId: null })) ??
      [],
  );
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [pickingReference, setPickingReference] = useState(false);
  const [pickingLot, setPickingLot] = useState<string | null>(null);
  const numbers = useRef({ cashNo: '', bankNo: '' });
  const lastInvoiceNo = useRef(initial.invoiceNo ?? '');

  useEffect(() => {
    if (record) return;
    void salesVouchersApi.nextNumbers().then((next) => {
      numbers.current = { cashNo: next.cashNo, bankNo: next.bankNo };
      form.setFieldsValue({ voucherNo: next.voucherNo, cashNo: next.cashNo, issueNo: next.issueNo });
    });
  }, [record, form]);

  // preserve: đọc được cả trường nằm ở tab đang không hiển thị.
  const watched = { form, preserve: true };
  const type = (Form.useWatch('type', watched) ?? initial.type ?? 1) as SalesType;
  const exporting = isExportSale(type);
  const partnerLabel = salesPartnerLabel(type);
  const isPaid = Form.useWatch('isPaid', watched) ?? initial.isPaid ?? false;
  const method = Form.useWatch('paymentMethod', watched) ?? initial.paymentMethod ?? 'cash';
  const isIssueStock = Form.useWatch('isIssueStock', watched) ?? initial.isIssueStock ?? true;
  const withInvoice = Form.useWatch('withInvoice', watched) ?? initial.withInvoice ?? false;
  const printList = Form.useWatch('printList', watched) ?? initial.printList ?? false;
  const customerId = Form.useWatch('customerId', watched) ?? initial.customerId;
  const referenceNote = Form.useWatch('referenceNote', watched) ?? initial.referenceNote ?? '';
  const prices = useCustomerPrices(readOnly ? null : customerId);

  const { addItem, itemModal } = useQuickAddItem(items, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );

  const options = useMemo(
    () => ({
      type,
      editable: !readOnly,
      issueStock: isIssueStock,
      items: items.filter((i) => i.isActive),
      onAddItem: addItem,
      warehouseCodes: (warehouses.data ?? []).map((w) => w.code),
      onPickLot: setPickingLot,
    }),
    [type, readOnly, isIssueStock, items, warehouses.data, addItem],
  );
  const goods = useMemo(() => goodsColumns(options), [options]);
  const tax = useMemo(() => taxColumns(options), [options]);
  const costs = useMemo(() => costColumns(options), [options]);
  const statistics = useMemo(() => statisticColumns(options), [options]);
  const totals = computeSalesTotals(lines);

  const applyEdit = (line: SalesVoucherLine, field: string): SalesVoucherLine => {
    const item = items.find((i) => i.code === line.itemCode);
    if (field === 'itemCode' && item) {
      return {
        ...line,
        ...clearedLot,
        waiting: false,
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        warehouseCode: item.warehouseCode ?? line.warehouseCode,
        unitPrice: salePriceOf(item, prices.data),
        ...typeDefaults(form.getFieldValue('type') as SalesType, item),
        discountAccount: item.discountAccount,
        inventoryAccount: item.inventoryAccount,
      };
    }
    // Đổi kho hoặc chờ hàng về thì lô đã chọn không còn đúng.
    if (field === 'warehouseCode' || (field === 'waiting' && line.waiting)) return { ...line, ...clearedLot };
    if (field === 'isPromotion' && !line.isPromotion && item) return { ...line, unitPrice: salePriceOf(item, prices.data) };
    return line;
  };

  const handleLinesChange = (next: SalesLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    const updated = next.map((line) => (line.id === edited.id ? computeSalesLine(applyEdit(line, edited.field)) : line));
    setLines(updated);
    const line = updated.find((l) => l.id === edited.id);
    if (line) void openLotPicker(line, edited.field, updated);
  };

  /** Chọn xong mã hàng, hoặc gõ số vượt phiếu đang lấy, thì mở hộp chọn phiếu nhập. */
  const openLotPicker = async (line: SalesVoucherLine, field: string, all: SalesVoucherLine[]) => {
    const item = items.find((i) => i.code === line.itemCode);
    if (!form.getFieldValue('isIssueStock') || !item || item.type === 'service' || line.waiting) return;
    if (field === 'itemCode') setPickingLot(line.id);
    if (field !== 'quantity' || !line.lotId) return;
    const lot = (await lotPickerApi.availableLots(item.id, record?.id)).find((l) => l.id === line.lotId);
    const others = all.filter((l) => l.id !== line.id && l.lotId === line.lotId).reduce((sum, l) => sum + l.quantity, 0);
    if (line.quantity > (lot?.remaining ?? 0) - others) setPickingLot(line.id);
  };

  const createLine = (): SalesLineRow => ({
    ...createEmptySalesLine(),
    id: uid(),
    debitAccount: debitAccountOf(Boolean(form.getFieldValue('isPaid')), form.getFieldValue('paymentMethod') ?? 'cash'),
  });

  /**
   * "Lập từ báo giá, đơn đặt hàng": đưa dòng đã chọn vào chứng từ, lấy số lượng, giá và thuế theo nguồn.
   * Dòng lập từ đơn nhớ dòng đơn gốc để số đã giao của đơn tăng. Phiếu nhập chọn sau như dòng nhập tay.
   */
  const addFromSource = (pick: SalesSourcePick) => {
    const first = pick.lines[0];
    if (!first) return;
    const type = form.getFieldValue('type') as SalesType;
    const customer = customers.data?.find((c) => c.id === first.customerId);
    if (customer && customer.id !== form.getFieldValue('customerId')) {
      form.setFieldsValue({ customerId: customer.id });
      void fillCustomer(customer);
    }
    const added = pick.lines.map((source) => {
      const base = applyEdit({ ...createLine(), itemCode: source.itemCode }, 'itemCode');
      return computeSalesLine({
        ...base,
        quantity: source.quantity,
        unitPrice: source.unitPrice,
        isPromotion: source.isPromotion,
        discountRate: source.discountRate,
        vatRate: type === 1 ? source.vatRate : base.vatRate,
        warehouseCode: 'warehouseCode' in source && source.warehouseCode ? source.warehouseCode : base.warehouseCode,
        ...(pick.kind === 'order'
          ? { salesOrder: (source as OpenSalesOrderLine).orderNo, salesOrderLineId: source.id }
          : {}),
      });
    });
    setLines((current) => [...current.filter((l) => l.itemCode), ...added]);
    // Báo giá không lưu liên kết ở dòng nên ghi số báo giá vào Tham chiếu; đơn đặt hàng đã có liên kết ở dòng.
    if (pick.kind === 'quote') {
      const quoteNos = [...new Set((pick.lines as QuoteSourceLine[]).map((l) => l.quoteNo))];
      const current = splitReferences(form.getFieldValue('referenceNote') ?? '');
      form.setFieldsValue({ referenceNote: [...current, ...quoteNos.filter((n) => !current.includes(n))].join(', ') });
    }
  };

  /** Một dòng cần nhiều phiếu nhập thì tách ra; phần còn thiếu thành dòng chưa chọn phiếu. */
  const applyLots = (lineId: string, picks: LotPick[], shortfall: number) => {
    setLines((current) =>
      current.flatMap((line) => {
        if (line.id !== lineId) return [line];
        const split = picks.map(({ lot, quantity }, index) =>
          computeSalesLine({
            ...line,
            id: index === 0 ? line.id : uid(),
            quantity,
            waiting: false,
            warehouseCode: lot.warehouseCode,
            lotId: lot.id,
            receiptNo: lot.receiptNo,
            unitCost: lot.unitCost,
            lotNo: lot.lotNo,
            expiryDate: lot.expiryDate,
          }),
        );
        if (shortfall > 0) split.push(computeSalesLine({ ...line, ...clearedLot, id: uid(), quantity: shortfall }));
        return split;
      }),
    );
    if (shortfall > 0) {
      void message.warning(
        `Còn thiếu ${fmtNumber(shortfall)}: đã tách thành dòng riêng. Chọn thêm phiếu nhập hoặc tích "Chờ hàng về".`,
      );
    }
  };

  const updateDueDate = (days: number | null | undefined) => {
    const date = form.getFieldValue('voucherDate') as Dayjs | undefined;
    form.setFieldsValue({ dueDate: days === null || days === undefined || !date ? null : date.add(days, 'day') });
  };

  const fillCustomer = async (customer: AccountObject | undefined) => {
    form.setFieldsValue({
      customerCode: customer?.code ?? '',
      customerName: customer?.name ?? '',
      taxCode: customer?.taxCode ?? '',
      address: customer?.address ?? '',
      contactName: customer?.contactName ?? '',
      buyerName: customer?.invoiceRecipientName ?? '',
      salesPersonId: customer?.salesPersonId ?? form.getFieldValue('salesPersonId') ?? null,
      paymentTerm: customer?.paymentTerm ?? null,
      creditDays: customer?.creditDays ?? null,
    });
    updateDueDate(customer?.creditDays);
    if (!customer) return;
    // Giá bán theo từng khách nên đổi khách thì lấy lại giá cho các dòng đã nhập.
    const known = await salesVouchersApi.customerPrices(customer.id);
    setLines((current) =>
      current.map((line) => {
        const item = items.find((i) => i.code === line.itemCode);
        return item ? computeSalesLine({ ...line, unitPrice: salePriceOf(item, known) }) : line;
      }),
    );
  };

  const handleValuesChange = (changed: Partial<SalesFormValues>) => {
    if ('type' in changed) {
      const next = changed.type!;
      // Theo ảnh: loại 2 đến 4 mặc định lập kèm hóa đơn; xuất khẩu không thu tiền ngay.
      form.setFieldsValue({ withInvoice: next !== 1 });
      if (isExportSale(next)) {
        form.setFieldsValue({ isPaid: false, paymentText: paymentTextOf(false, 'cash') });
      }
      if (!salesPartnerLabel(next)) form.setFieldsValue({ partnerId: null, partnerName: '' });
      const account = debitAccountOf(Boolean(form.getFieldValue('isPaid')), form.getFieldValue('paymentMethod') ?? 'cash');
      setLines((current) =>
        current.map((line) => {
          const item = items.find((i) => i.code === line.itemCode);
          return item ? computeSalesLine({ ...line, ...typeDefaults(next, item), debitAccount: account }) : line;
        }),
      );
    }
    if ('isPaid' in changed || 'paymentMethod' in changed) {
      const paid = Boolean(form.getFieldValue('isPaid'));
      const next = (form.getFieldValue('paymentMethod') ?? 'cash') as SalesVoucher['paymentMethod'];
      const account = debitAccountOf(paid, next);
      form.setFieldsValue({ paymentText: paymentTextOf(paid, next) });
      // Tiền mặt và chuyển khoản đánh số riêng.
      if (!record) form.setFieldsValue({ cashNo: next === 'cash' ? numbers.current.cashNo : numbers.current.bankNo });
      setLines((current) => current.map((l) => ({ ...l, debitAccount: account })));
    }
    if ('postingDate' in changed) form.setFieldsValue({ issuePostingDate: changed.postingDate });
    if ('voucherDate' in changed) form.setFieldsValue({ issueDate: changed.voucherDate });
    if ('creditDays' in changed || 'voucherDate' in changed) {
      updateDueDate(form.getFieldValue('creditDays') as number | null);
    }
    if ('invoiceNo' in changed) {
      const previous = lastInvoiceNo.current;
      const next = changed.invoiceNo?.trim() ?? '';
      for (const [name, base] of Object.entries(DESCRIPTIONS) as [keyof typeof DESCRIPTIONS, string][]) {
        // Chỉ đổi diễn giải còn là chữ tự điền.
        if (form.getFieldValue(name) === withInvoiceNo(base, previous)) {
          form.setFieldValue(name, withInvoiceNo(base, next));
        }
      }
      lastInvoiceNo.current = next;
    }
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as SalesFormValues;
    const customer = customers.data?.find((c) => c.id === values.customerId);
    if (!customer) {
      message.error('Vui lòng chọn khách hàng.');
      return;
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
    if (!(values.isPaid ? values.cashNo : values.voucherNo).trim()) {
      message.error('Nhập số chứng từ.');
      return;
    }
    if (!values.salesPersonId) {
      message.error('Chọn NV bán hàng.');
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
    const iso = (date: Dayjs | null | undefined) => (date ? date.format(ISO_DATE) : null);
    const input: SalesVoucherInput = {
      ...values,
      customerId: customer.id,
      customerCode: customer.code,
      customerName: values.customerName.trim() || customer.name,
      salesPersonId: values.salesPersonId ?? null,
      voucherNo: values.isPaid ? '' : values.voucherNo.trim(),
      cashNo: values.isPaid ? values.cashNo.trim() : '',
      issueNo: values.isIssueStock ? values.issueNo.trim() : '',
      isInvoiced: values.withInvoice || values.isInvoiced,
      paymentTerm: values.isPaid ? null : (values.paymentTerm ?? null),
      creditDays: values.isPaid ? null : (values.creditDays ?? null),
      dueDate: values.isPaid ? null : iso(values.dueDate),
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      issuePostingDate: values.issuePostingDate.format(ISO_DATE),
      issueDate: values.issueDate.format(ISO_DATE),
      invoiceDate: values.withInvoice ? iso(values.invoiceDate) : null,
      listDate: values.printList ? iso(values.listDate) : null,
      partnerId: salesPartnerLabel(values.type) ? (values.partnerId ?? null) : null,
      partnerName: salesPartnerLabel(values.type) ? values.partnerName.trim() : '',
      contractDate: isExportSale(values.type) ? iso(values.contractDate) : null,
      contractNo: isExportSale(values.type) ? values.contractNo : '',
      receivingPlace: isExportSale(values.type) ? values.receivingPlace : '',
      billOfLadingNo: isExportSale(values.type) ? values.billOfLadingNo : '',
      containerNo: isExportSale(values.type) ? values.containerNo : '',
      carrier: isExportSale(values.type) ? values.carrier : '',
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu chứng từ bán hàng.');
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
      title: 'Xóa chứng từ bán hàng',
      content: `Bạn có chắc muốn xóa chứng từ ${salesNumberOf(record)} không?${record.isIssueStock ? ' Hàng đã xuất sẽ được trả lại tồn.' : ''}`,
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
    ...(type === 1
      ? [{ key: 'invoice', label: 'Lập HĐ', icon: <FileDoneOutlined />, disabled: editing || withInvoice, onClick: notReady }]
      : []),
    { key: 'issue', label: 'Lập phiếu xuất', icon: <ExportOutlined />, disabled: editing || isIssueStock, onClick: notReady },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: onReset },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    { key: 'send', label: 'Gửi email, Zalo', icon: <MailOutlined />, disabled: editing, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const customerRows = (customers.data ?? []).filter((c) => c.isActive || c.id === customerId);
  // [GIẢ ĐỊNH] Bên giao đại lý, bên ủy thác chọn trong khách hàng và nhà cung cấp.
  const partnerRows = [
    ...new Map([...(suppliers.data ?? []), ...(customers.data ?? [])].map((o) => [o.id, o])).values(),
  ].filter((o) => o.isActive);
  const date = <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />;

  const customerField = (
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
  );
  const field = (name: keyof SalesFormValues, label: string) => (
    <Form.Item name={name} label={label}>
      <Input />
    </Form.Item>
  );
  const salesPerson = (
    <Form.Item name="salesPersonId" label="NV bán hàng" required>
      <EmployeeSelect disabled={readOnly} />
    </Form.Item>
  );
  const attached = (
    <Form.Item name="attached" label="Kèm theo">
      <Input suffix="chứng từ gốc" />
    </Form.Item>
  );
  const partnerField = partnerLabel && (
    <Form.Item label={partnerLabel}>
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="partnerId" noStyle>
            <PartnerPicker
              rows={partnerRows}
              disabled={readOnly}
              onPicked={(id) => form.setFieldsValue({ partnerName: partnerRows.find((o) => o.id === id)?.name ?? '' })}
            />
          </Form.Item>
        </div>
        <Form.Item name="partnerName" noStyle>
          <Input aria-label={`Tên ${partnerLabel.toLowerCase()}`} />
        </Form.Item>
      </div>
    </Form.Item>
  );
  const invoiced = type === 1 && !withInvoice && (
    <Form.Item name="isInvoiced" valuePropName="checked" className="sales-invoiced">
      <Checkbox>Đã lập hóa đơn</Checkbox>
    </Form.Item>
  );
  const noted = splitReferences(referenceNote);
  /** Đơn đặt hàng đã lập chứng từ này (liên kết ở dòng hàng), hiện cùng các tham chiếu nhập tay. */
  const linkedOrders = [...new Set(lines.map((l) => l.salesOrder).filter(Boolean))];
  // Đã lưu thì số đơn hiện ở các liên kết bên cạnh; chưa lưu (vừa chọn từ đơn) thì hiện tạm ở đây.
  const references = record ? noted : [...noted, ...linkedOrders.filter((n) => !noted.includes(n))];
  const reference = (
    <Form.Item label="Tham chiếu">
      <span className="po-refs">{references.join(', ')}</span>
      <Button
        size="small"
        icon={<SearchOutlined />}
        title="Chọn chứng từ tham chiếu"
        disabled={readOnly}
        onClick={() => setPickingReference(true)}
      />
      <span className="po-refs-linked"><LinkedDocs kind="salesVoucher" id={record?.id} /></span>
      {!readOnly && noted.length > 0 && (
        <Button size="small" type="link" onClick={() => form.setFieldsValue({ referenceNote: '' })}>
          Bỏ tham chiếu
        </Button>
      )}
    </Form.Item>
  );

  const box = (children: ReactNode, side: ReactNode, sideTitle = 'Chứng từ') => (
    <div className={`po-header voucher-head${partnerLabel ? ' sales-head-partner' : ''}`}>
      <fieldset className="po-box">
        <legend>Thông tin chung</legend>
        {children}
      </fieldset>
      <fieldset className="po-box">
        <legend>{sideTitle}</legend>
        {side}
      </fieldset>
    </div>
  );

  const documentBox = (
    postingName: 'postingDate' | 'issuePostingDate',
    dateName: 'voucherDate' | 'issueDate',
    numberName: 'voucherNo' | 'cashNo' | 'issueNo',
    numberLabel: string,
  ) => (
    <>
      <Form.Item name={postingName} label="Ngày hạch toán">
        {date}
      </Form.Item>
      <Form.Item name={dateName} label="Ngày chứng từ">
        {date}
      </Form.Item>
      {field(numberName, numberLabel)}
    </>
  );

  const debtTab = box(
    <>
      {customerField}
      <div className="po-row">
        {field('taxCode', 'Mã số thuế')}
        {field('contactName', 'Người liên hệ')}
      </div>
      {field('address', 'Địa chỉ')}
      {field('description', 'Diễn giải')}
      {partnerField}
      <div className="po-row">
        {salesPerson}
        {invoiced}
      </div>
      {reference}
    </>,
    documentBox('postingDate', 'voucherDate', 'voucherNo', 'Số chứng từ'),
  );

  const cashTab = box(
    <>
      {customerField}
      {field('payer', 'Người nộp')}
      {field('address', 'Địa chỉ')}
      {field('payReason', 'Lý do nộp')}
      {partnerField}
      <div className="po-row">
        {salesPerson}
        {attached}
        {invoiced}
      </div>
      {reference}
    </>,
    documentBox('postingDate', 'voucherDate', 'cashNo', method === 'cash' ? 'Số phiếu thu' : 'Số chứng từ'),
  );

  const issueTab = box(
    <>
      {customerField}
      {field('receiver', 'Người nhận')}
      {field('address', 'Địa chỉ')}
      {field('issueReason', 'Lý do xuất')}
      <div className="po-row">
        {salesPerson}
        {attached}
      </div>
      {reference}
    </>,
    documentBox('issuePostingDate', 'issueDate', 'issueNo', 'Số phiếu xuất'),
  );

  const invoiceTab = box(
    <>
      {customerField}
      {field('address', 'Địa chỉ')}
      <div className="po-row">
        {field('taxCode', 'Mã số thuế')}
        {field('bankAccount', 'TK ngân hàng')}
      </div>
      <div className="po-row">
        {field('buyerName', 'Người mua hàng')}
        {field('paymentText', 'Hình thức TT')}
      </div>
      {reference}
    </>,
    <>
      {field('invoiceForm', 'Mẫu số HĐ')}
      {field('invoiceSeries', 'Ký hiệu HĐ')}
      {field('invoiceNo', 'Số hóa đơn')}
      <Form.Item name="invoiceDate" label="Ngày hóa đơn">
        <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
      </Form.Item>
    </>,
    'Hóa đơn',
  );

  const headerTabs = [
    isPaid
      ? { key: 'cash', label: method === 'cash' ? 'Phiếu thu' : 'Báo có', children: cashTab }
      : { key: 'debt', label: 'Chứng từ ghi nợ', children: debtTab },
    ...(isIssueStock ? [{ key: 'issue', label: 'Phiếu xuất', children: issueTab }] : []),
    ...(withInvoice ? [{ key: 'invoice', label: 'Hóa đơn', children: invoiceTab }] : []),
  ];

  const lineGrid = (columns: ColDef<SalesLineRow>[]) => (
    <EditableListGrid<SalesLineRow>
      // Mỗi loại bán một bộ cột; dựng lại lưới để đúng thứ tự.
      key={type}
      rows={lines}
      columns={columns}
      createRow={createLine}
      onChange={handleLinesChange}
      readOnly={readOnly}
      totalRow={salesTotalRow(lines)}
      height={230}
    />
  );

  const otherTab = (
    <div className="sales-other">
      <div className="po-row">
        <Form.Item name="printList" valuePropName="checked">
          <Checkbox>In kèm bảng kê</Checkbox>
        </Form.Item>
        <Form.Item name="listNo" label="Số" labelCol={{ flex: '40px' }}>
          <Input disabled={readOnly || !printList} />
        </Form.Item>
        <Form.Item name="listDate" label="Ngày" labelCol={{ flex: '48px' }}>
          <DatePicker format="DD/MM/YYYY" disabled={readOnly || !printList} />
        </Form.Item>
        <Form.Item name="commonItemName" label="Tên mặt hàng chung">
          <Input disabled={readOnly || !printList} />
        </Form.Item>
      </div>
      <Form.Item name="deliveryPlace" label="Địa điểm giao hàng">
        <AutoComplete
          options={[...new Set(customerRows.filter((c) => c.id === customerId && c.address).map((c) => c.address))].map(
            (value) => ({ value }),
          )}
        />
      </Form.Item>
      <Form.Item name="otherTerms" label="Điều khoản khác">
        <Input.TextArea rows={exporting ? 2 : 3} />
      </Form.Item>
      {exporting && (
        <>
          <div className="po-row">
            {field('contractNo', 'Số hợp đồng')}
            <Form.Item name="contractDate" label="Ngày hợp đồng">
              <DatePicker format="DD/MM/YYYY" />
            </Form.Item>
          </div>
          {field('receivingPlace', 'Địa điểm nhận hàng')}
          <div className="po-row">
            {field('billOfLadingNo', 'Số vận đơn')}
            {field('containerNo', 'Số container')}
          </div>
          {field('carrier', 'ĐV vận chuyển')}
        </>
      )}
    </div>
  );

  const lineTabs = [
    { key: 'goods', label: '1. Hàng tiền', children: lineGrid(goods) },
    { key: 'tax', label: '2. Thuế', children: lineGrid(tax) },
    { key: 'cost', label: '3. Giá vốn', children: lineGrid(costs) },
    { key: 'statistics', label: '4. Thống kê', children: lineGrid(statistics) },
    { key: 'other', label: '5. Khác', children: otherTab },
  ];

  const total = (label: string, value: number) => (
    <div className="po-total-item">
      <span className="po-total-label">{label}</span>
      <span className="po-total-value">{fmtNumber(value)}</span>
    </div>
  );

  const lotLine = lines.find((l) => l.id === pickingLot);
  const takenByOthers: Record<string, number> = {};
  for (const line of lines) {
    if (line.lotId && line.id !== pickingLot) takenByOthers[line.lotId] = (takenByOthers[line.lotId] ?? 0) + line.quantity;
  }

  return (
    <>
      <Toolbar actions={actions} stacked />
      <Form<SalesFormValues>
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
          <h2>Chứng từ bán hàng</h2>
          <Form.Item name="type" noStyle>
            {/* [GIẢ ĐỊNH] Chỉ đổi loại khi đang thêm mới. */}
            <Select options={TYPE_OPTIONS} style={{ width: 300 }} disabled={mode !== 'create'} />
          </Form.Item>
          <Form.Item name="isIssueStock" valuePropName="checked" noStyle>
            <Checkbox>Kiêm phiếu xuất kho</Checkbox>
          </Form.Item>
          <Form.Item name="withInvoice" valuePropName="checked" noStyle>
            <Checkbox>Lập kèm hóa đơn</Checkbox>
          </Form.Item>
          {record && (
            <span className={isSalesIssued(record) ? 'issue-status done' : 'issue-status'}>
              {isSalesIssued(record) ? 'Đã xuất hàng' : 'Chưa xuất hàng'}
            </span>
          )}
        </div>
        <div className="voucher-payment">
          <SalesSourceLookup
            disabled={readOnly}
            customerId={customerId}
            linked={linkedOrders.length > 0 ? { kind: 'order', nos: linkedOrders } : undefined}
            onPick={addFromSource}
          />
          <Form.Item name="isPaid" noStyle>
            <Radio.Group
              disabled={readOnly || exporting}
              options={[
                { value: false, label: 'Chưa thu tiền' },
                { value: true, label: 'Thu tiền ngay' },
              ]}
            />
          </Form.Item>
          <Form.Item name="paymentMethod" noStyle>
            <Select options={METHOD_OPTIONS} style={{ width: 150 }} disabled={readOnly || !isPaid || exporting} />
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
        <div className="po-totals">
          {total('Tổng tiền hàng', totals.goodsAmount)}
          {(!exporting || totals.vatAmount > 0) && total('Tiền thuế GTGT', totals.vatAmount)}
          {total('Tiền chiết khấu', totals.discountAmount)}
          {total('Tổng tiền thanh toán', totals.payableAmount)}
        </div>
      </div>

      {/* Đặt ngoài Form để không bị khóa theo chế độ xem. */}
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
          onPick={(added) => form.setFieldsValue({ referenceNote: [...noted, ...added].join(', ') })}
          onClose={() => setPickingReference(false)}
        />
      )}
      {itemModal}
      {lotLine && (
        <LotPickerModal
          key={lotLine.id}
          itemName={lotLine.itemName}
          currentLotId={lotLine.lotId}
          onWaiting={(quantity) =>
            setLines((current) =>
              current.map((l) => (l.id === lotLine.id ? computeSalesLine({ ...l, ...clearedLot, quantity, waiting: true }) : l)),
            )
          }
          itemId={lotLine.itemId}
          itemCode={lotLine.itemCode}
          needed={lotLine.quantity}
          taken={takenByOthers}
          exceptVoucherId={record?.id}
          onPick={(picks, shortfall) => applyLots(lotLine.id, picks, shortfall)}
          onClose={() => setPickingLot(null)}
        />
      )}
    </>
  );
}

/** Ô chọn bên giao đại lý hoặc bên ủy thác. */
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
