import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
  computeSalesReturnLine,
  computeSalesReturnTotals,
  createEmptySalesReturnLine,
  SALES_RETURN_TYPE_LABEL,
  salePriceOf,
  salesReturnPartnerLabel,
  splitReferences,
  uid,
  type AccountObject,
  type ItemRow,
  type ReturnPriceMode,
  type ReturnSettlement,
  type SalesReturn,
  type SalesReturnInput,
  type SalesReturnLine,
  type SalesReturnSource,
  type SalesReturnType,
} from '@foodland/shared';
import { CustomerFormModal, customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { useSuppliers } from '@/features/catalog/suppliers';
import { useWarehouses } from '@/features/catalog/warehouses';
import { useCustomerPrices } from '@/features/sales/customer-prices';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import {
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
  type LookupColumn,
  type ToolbarAction,
} from '@/shared/ui';
import { salesReturnsApi } from '../api/salesReturnsApi';
import {
  costColumns,
  goodsColumns,
  salesReturnTotalRow,
  statisticColumns,
  taxColumns,
  type SalesReturnLineRow,
} from '../config/lineColumns';
import { useDeleteSalesReturn, useReturnSources, useSalesReturn, useSaveSalesReturn, useSoldIssues } from '../hooks/useSalesReturns';
import { PickSalesVoucherModal } from './PickSalesVoucherModal';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type SalesReturnFormMode = 'view' | 'edit' | 'create';

type FormValues = Omit<
  SalesReturnInput,
  'lines' | 'postingDate' | 'voucherDate' | 'invoiceDate' | 'customerId' | 'partnerId'
> & {
  customerId?: string;
  partnerId?: string | null;
  postingDate: Dayjs;
  voucherDate: Dayjs;
  invoiceDate: Dayjs | null;
};

const getId = (o: AccountObject) => o.id;
const getCode = (o: AccountObject) => o.code;
const TYPE_OPTIONS = Object.entries(SALES_RETURN_TYPE_LABEL).map(([value, label]) => ({ value: Number(value), label }));
/** [GIẢ ĐỊNH] Ảnh chỉ thấy "Lấy từ giá xuất kho"; giống phiếu nhập hàng bán trả lại ở Kho. */
const PRICE_OPTIONS: { value: ReturnPriceMode; label: string }[] = [
  { value: 'fromIssue', label: 'Lấy từ giá xuất kho' },
  { value: 'manual', label: 'Nhập đơn giá bằng tay' },
];
const costOf = (item: ItemRow) => Math.round(item.purchasePrice * (1 + (item.vatRate ?? 0) / 100));

type VoucherOption = Pick<SalesReturnSource, 'voucherId' | 'voucherNo' | 'voucherDate' | 'customerName' | 'invoiceNo'>;
/** Danh sách xổ xuống của ô "Nhập số HĐ/số CT bán hàng". */
const voucherColumns: LookupColumn<VoucherOption>[] = [
  { title: 'Số chứng từ', width: 120, render: (v) => v.voucherNo },
  { title: 'Ngày chứng từ', width: 120, render: (v) => fmtDate(v.voucherDate) },
  { title: 'Số hóa đơn', width: 110, render: (v) => v.invoiceNo },
  { title: 'Khách hàng', width: 260, render: (v) => v.customerName },
];
const getVoucherId = (v: VoucherOption) => v.voucherId;
const getVoucherNo = (v: VoucherOption) => v.voucherNo;

interface SalesReturnFormModalProps {
  mode: SalesReturnFormMode;
  id: string | null;
  /** Nhân bản từ chứng từ này. */
  draft?: SalesReturn;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: SalesReturnFormMode) => void;
  onClose: () => void;
}

function SalesReturnFormModalView(props: SalesReturnFormModalProps) {
  // Đổi key để dựng lại form khi chuyển chứng từ, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const record = useSalesReturn(creating ? null : props.id);
  const waiting = !creating && (record.isFetching || !record.data);
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <SalesReturnForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : record.data}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const SalesReturnFormModal = withAccess(['salesReturns'], SalesReturnFormModalView);

function initialValues(source?: SalesReturn, copying = false): Partial<FormValues> {
  const today = dayjs();
  const day = (iso: string | null | undefined) => (iso && !copying ? dayjs(iso) : today);
  return {
    type: source?.type ?? 1,
    settlement: source?.settlement ?? 'offsetDebt',
    isStockIn: source?.isStockIn ?? true,
    priceMode: source?.priceMode ?? 'fromIssue',
    customerId: source?.customerId,
    customerCode: source?.customerCode ?? '',
    customerName: source?.customerName ?? '',
    address: source?.address ?? '',
    taxCode: source?.taxCode ?? '',
    partnerId: source?.partnerId ?? null,
    partnerName: source?.partnerName ?? '',
    salesPersonId: source?.salesPersonId ?? null,
    attached: source?.attached ?? '',
    referenceNote: copying ? '' : (source?.referenceNote ?? ''),
    postingDate: day(source?.postingDate),
    voucherDate: day(source?.voucherDate),
    description: source?.description ?? '',
    debitNo: copying ? '' : (source?.debitNo ?? ''),
    cashNo: copying ? '' : (source?.cashNo ?? ''),
    receiver: source?.receiver ?? '',
    receiptNo: copying ? '' : (source?.receiptNo ?? ''),
    deliverer: source?.deliverer ?? '',
    invoiceForm: source?.invoiceForm ?? '',
    invoiceSeries: source?.invoiceSeries ?? '',
    invoiceNo: copying ? '' : (source?.invoiceNo ?? ''),
    invoiceDate: source && !copying ? (source.invoiceDate ? dayjs(source.invoiceDate) : null) : today,
    currencyCode: source?.currencyCode ?? 'VND',
    exchangeRate: source?.exchangeRate ?? 1,
  };
}

function SalesReturnForm({
  mode,
  record,
  draft,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: SalesReturnFormModalProps & { record?: SalesReturn; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const items = useItems();
  const warehouses = useWarehouses();
  const save = useSaveSalesReturn();
  const remove = useDeleteSalesReturn();
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record ?? draft, !record && Boolean(draft)));
  // Nhân bản giữ chứng từ bán gốc; số còn nhận lại được kiểm tra lúc cất.
  const [lines, setLines] = useState<SalesReturnLine[]>(
    () =>
      record?.lines ??
      draft?.lines.map((l) => ({ ...l, id: uid() })) ??
      [],
  );
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [pickingReference, setPickingReference] = useState(false);
  const [pickingVoucher, setPickingVoucher] = useState(false);

  useEffect(() => {
    if (record) return;
    void salesReturnsApi.nextNumbers().then((numbers) => form.setFieldsValue(numbers));
  }, [record, form]);

  // preserve: đọc được cả trường nằm ở tab đang không hiển thị.
  const watched = { form, preserve: true };
  const type = (Form.useWatch('type', watched) ?? initial.type ?? 1) as SalesReturnType;
  const settlement = (Form.useWatch('settlement', watched) ?? initial.settlement) as ReturnSettlement;
  const isStockIn = Form.useWatch('isStockIn', watched) ?? initial.isStockIn ?? true;
  const priceMode = (Form.useWatch('priceMode', watched) ?? initial.priceMode ?? 'fromIssue') as ReturnPriceMode;
  const customerId = Form.useWatch('customerId', watched) ?? initial.customerId;
  const referenceNote = Form.useWatch('referenceNote', watched) ?? initial.referenceNote ?? '';
  const references = splitReferences(referenceNote);
  const prices = useCustomerPrices(readOnly ? null : customerId);
  const sources = useReturnSources(type, record?.id, !readOnly);
  const soldIssues = useSoldIssues(!readOnly);

  const cash = settlement === 'cash';
  const partnerLabel = salesReturnPartnerLabel(type);
  const settleAccount = (value = form.getFieldValue('settlement') as ReturnSettlement) => (value === 'cash' ? '1111' : '131');
  // Chỉ gợi ý phiếu xuất của khách đang chọn.
  const issues = useMemo(
    () => (soldIssues.data ?? []).filter((x) => !customerId || x.customerId === customerId),
    [soldIssues.data, customerId],
  );

  /** Chọn "Số phiếu xuất" thì lấy kho, hạn dùng, số lô và (nếu chọn lấy từ giá xuất kho) giá vốn của lần bán đó. */
  const applyIssue = (line: SalesReturnLine): SalesReturnLine => {
    const issue = issues.find((x) => x.docNo === line.issueNo && x.itemCode === line.itemCode);
    if (!issue) return line;
    return {
      ...line,
      warehouseCode: issue.warehouseCode,
      expiryDate: issue.expiryDate,
      lotNo: issue.lotNo,
      unitCost: priceMode === 'fromIssue' ? issue.unitCost : line.unitCost,
    };
  };

  const handleLinesChange = (next: SalesReturnLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        let row: SalesReturnLine = line;
        if (edited.field === 'itemCode') {
          const item = items.data?.find((i) => i.code === line.itemCode);
          if (item) {
            row = {
              ...row,
              itemId: item.id,
              itemName: item.name,
              unit: item.unit,
              unitPrice: salePriceOf(item, prices.data),
              vatRate: item.vatRate ?? 0,
              warehouseCode: item.warehouseCode ?? row.warehouseCode,
              inventoryAccount: item.inventoryAccount,
              settleAccount: settleAccount(),
              unitCost: priceMode === 'manual' ? costOf(item) : 0,
              lotNo: '',
              expiryDate: null,
              issueNo: '',
              // Chọn hàng khác thì không còn thuộc dòng chứng từ bán cũ.
              salesVoucherLineId: null,
              salesVoucherNo: '',
              salesOrderNo: '',
            };
          }
        }
        if (edited.field === 'issueNo') row = applyIssue(row);
        return computeSalesReturnLine(row, type);
      }),
    );
  };

  const { addItem, itemModal } = useQuickAddItem(items.data, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );

  const columnOptions = useMemo(
    () => ({
      type,
      settlement,
      priceMode,
      editable: !readOnly,
      items: (items.data ?? []).filter((i) => i.isActive),
      onAddItem: addItem,
      warehouseCodes: (warehouses.data ?? []).map((w) => w.code),
      issues,
    }),
    [type, settlement, priceMode, readOnly, items.data, warehouses.data, addItem, issues],
  );
  const goods = useMemo(() => goodsColumns(columnOptions), [columnOptions]);
  const tax = useMemo(() => taxColumns(columnOptions), [columnOptions]);
  const cost = useMemo(() => costColumns(columnOptions), [columnOptions]);
  const statistics = useMemo(() => statisticColumns(columnOptions), [columnOptions]);
  const totals = computeSalesReturnTotals(lines);

  const createLine = (): SalesReturnLine => ({
    ...createEmptySalesReturnLine(),
    settleAccount: settleAccount(),
  });

  const fillCustomer = (customer: AccountObject | undefined) => {
    form.setFieldsValue({
      customerCode: customer?.code ?? '',
      customerName: customer?.name ?? '',
      address: customer?.address ?? '',
      taxCode: customer?.taxCode ?? '',
      salesPersonId: customer?.salesPersonId ?? form.getFieldValue('salesPersonId') ?? null,
    });
  };

  /** Đổi khách thì bỏ các dòng đã lấy từ chứng từ bán của khách cũ. */
  const changeCustomer = (id: string | null) => {
    fillCustomer(customers.data?.find((c) => c.id === id));
    setLines((current) => current.filter((l) => !l.salesVoucherLineId));
  };

  const addSources = (picked: SalesReturnSource[]) => {
    const first = picked[0];
    if (!first) return;
    const changed = Boolean(customerId) && customerId !== first.customerId;
    form.setFieldsValue({ customerId: first.customerId });
    fillCustomer(customers.data?.find((c) => c.id === first.customerId));
    if (partnerLabel) form.setFieldsValue({ partnerId: first.partnerId, partnerName: first.partnerName });
    setLines((current) => {
      // Dòng nhập tay không có chứng từ gốc thì không cất được nên bỏ khi nạp từ chứng từ bán.
      const kept = current.filter((l) => l.salesVoucherLineId && !changed);
      const used = new Set(kept.map((l) => l.salesVoucherLineId));
      const added = picked
        .filter((s) => !used.has(s.id))
        .map((s) => {
          const item = items.data?.find((i) => i.id === s.itemId);
          return computeSalesReturnLine(
            {
              ...createEmptySalesReturnLine(),
              itemId: s.itemId,
              itemCode: s.itemCode,
              itemName: s.itemName,
              unit: s.unit,
              quantity: s.available,
              unitPrice: s.unitPrice,
              discountRate: s.discountRate,
              vatRate: s.vatRate,
              settleAccount: settleAccount(),
              inventoryAccount: item?.inventoryAccount ?? '',
              warehouseCode: s.warehouseCode,
              unitCost: priceMode === 'fromIssue' ? s.unitCost : item ? costOf(item) : 0,
              lotNo: s.lotNo,
              expiryDate: s.expiryDate,
              issueNo: s.issueNo,
              salesVoucherLineId: s.id,
              salesVoucherNo: s.voucherNo,
              salesOrderNo: s.salesOrderNo,
            },
            type,
          );
        });
      return [...kept, ...added];
    });
  };

  const handleValuesChange = (changed: Partial<FormValues>) => {
    if ('type' in changed) {
      // Mỗi loại có chứng từ bán gốc riêng: bỏ dòng đã lấy theo loại cũ.
      form.setFieldsValue({ partnerId: null, partnerName: '' });
      setLines((current) => current.filter((l) => !l.salesVoucherLineId).map((l) => computeSalesReturnLine(l, changed.type as SalesReturnType)));
    }
    if ('settlement' in changed) {
      const account = settleAccount(changed.settlement);
      setLines((current) => current.map((l) => ({ ...l, settleAccount: account })));
    }
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const customer = customers.data?.find((c) => c.id === values.customerId);
    if (!customer) {
      message.error('Vui lòng chọn khách hàng.');
      return;
    }
    if (!values.salesPersonId) {
      message.error('Chọn NV bán hàng.');
      return;
    }
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) {
      message.error('Chứng từ cần có ít nhất một dòng hàng.');
      return;
    }
    const unlinked = filled.find((l) => !l.salesVoucherLineId);
    if (unlinked) {
      message.error(
        `${unlinked.itemCode}: bắt buộc chọn từ chứng từ bán gốc. Nhập số vào ô "Nhập số HĐ/số CT bán hàng" hoặc bấm kính lúp.`,
      );
      return;
    }
    const goodsIds = new Set((items.data ?? []).filter((i) => i.type !== 'service').map((i) => i.id));
    const noCost = filled.find((l) => values.isStockIn && goodsIds.has(l.itemId) && !(l.unitCost > 0));
    if (noCost) {
      message.error(
        `${noCost.itemCode}: chưa có giá vốn. Chọn "Số phiếu xuất" ở cột cuối, hoặc đổi "Đơn giá nhập kho" sang nhập tay.`,
      );
      return;
    }
    const iso = (value: Dayjs | null | undefined) => (value ? value.format(ISO_DATE) : null);
    const isCash = values.settlement === 'cash';
    const input: SalesReturnInput = {
      ...values,
      customerId: customer.id,
      customerCode: customer.code,
      customerName: values.customerName.trim() || customer.name,
      partnerId: partnerLabel ? (values.partnerId ?? null) : null,
      partnerName: partnerLabel ? values.partnerName.trim() : '',
      salesPersonId: values.salesPersonId ?? null,
      debitNo: isCash ? '' : values.debitNo.trim(),
      cashNo: isCash ? values.cashNo.trim() : '',
      receiptNo: values.isStockIn ? values.receiptNo.trim() : '',
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      invoiceDate: iso(values.invoiceDate),
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu chứng từ hàng bán bị trả lại.');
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
      title: 'Xóa chứng từ hàng bán bị trả lại',
      content: `Bạn có chắc muốn xóa chứng từ này không?${record.isStockIn ? ' Hàng đã nhập lại kho sẽ bị trừ ra.' : ''}`,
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
    { key: 'receipt', label: 'Lập PN', icon: <FileDoneOutlined />, disabled: editing || isStockIn, onClick: notReady },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: onReset },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const customerRows = (customers.data ?? []).filter((c) => c.isActive || c.id === customerId);
  // [GIẢ ĐỊNH] Bên giao đại lý, bên ủy thác chọn trong khách hàng và nhà cung cấp (như chứng từ bán).
  const partnerRows = [
    ...new Map([...(suppliers.data ?? []), ...(customers.data ?? [])].map((o) => [o.id, o])).values(),
  ].filter((o) => o.isActive);
  const available = sources.data ?? [];
  const voucherOptions = [
    ...new Map(available.filter((s) => !customerId || s.customerId === customerId).map((s) => [s.voucherId, s])).values(),
  ];
  const date = <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />;

  const customerField = (
    <Form.Item label="Khách hàng" required>
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="customerId" noStyle>
            <ObjectPicker rows={customerRows} disabled={readOnly} onAdd={() => setAddingCustomer(true)} onPicked={changeCustomer} />
          </Form.Item>
        </div>
        <Form.Item name="customerName" noStyle>
          <Input aria-label="Tên khách hàng" />
        </Form.Item>
      </div>
    </Form.Item>
  );
  const partnerField = partnerLabel && (
    <Form.Item label={partnerLabel}>
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="partnerId" noStyle>
            <ObjectPicker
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
  const field = (name: keyof FormValues, label: string) => (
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
  const reference = (
    <Form.Item label="Tham chiếu">
      <span className="po-refs">{references.join(', ')}</span>
      <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
      <span className="po-refs-linked"><LinkedDocs kind="salesReturn" id={record?.id} /></span>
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
  const documentBox = (numberName: 'debitNo' | 'cashNo' | 'receiptNo', numberLabel: string) => (
    <>
      <Form.Item name="postingDate" label="Ngày hạch toán">
        {date}
      </Form.Item>
      <Form.Item name="voucherDate" label="Ngày chứng từ">
        {date}
      </Form.Item>
      {field(numberName, numberLabel)}
    </>
  );

  const debtTab = box(
    <>
      {customerField}
      {field('description', 'Diễn giải')}
      {partnerField}
      {salesPerson}
      {reference}
    </>,
    documentBox('debitNo', 'Số chứng từ'),
  );
  const cashTab = box(
    <>
      {customerField}
      {field('address', 'Địa chỉ')}
      {field('receiver', 'Người nhận')}
      {field('description', 'Lý do chi')}
      {partnerField}
      <div className="po-row">
        {salesPerson}
        {attached}
      </div>
      {reference}
    </>,
    documentBox('cashNo', 'Số chứng từ'),
  );
  const receiptTab = box(
    <>
      {customerField}
      {field('deliverer', 'Người giao hàng')}
      {field('description', 'Diễn giải')}
      <div className="po-row">
        {salesPerson}
        {attached}
      </div>
      {reference}
    </>,
    documentBox('receiptNo', 'Số phiếu nhập'),
  );
  const invoiceTab = box(
    <>
      {customerField}
      {field('address', 'Địa chỉ')}
      <Form.Item name="taxCode" label="Mã số thuế">
        <Input style={{ width: 220 }} />
      </Form.Item>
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
    cash ? { key: 'cash', label: 'Phiếu chi', children: cashTab } : { key: 'debt', label: 'Giảm trừ công nợ', children: debtTab },
    ...(isStockIn ? [{ key: 'receipt', label: 'Phiếu nhập', children: receiptTab }] : []),
    { key: 'invoice', label: 'Hóa đơn', children: invoiceTab },
  ];

  const lineGrid = (columns: ColDef<SalesReturnLineRow>[]) => (
    <EditableListGrid<SalesReturnLineRow>
      // Mỗi bố cục có bộ cột riêng; dựng lại lưới để đúng thứ tự.
      key={`${type}-${settlement}-${isStockIn}-${priceMode}`}
      rows={lines}
      columns={columns}
      createRow={createLine}
      onChange={handleLinesChange}
      readOnly={readOnly}
      totalRow={salesReturnTotalRow(lines)}
      height={230}
    />
  );
  // Ủy thác xuất khẩu không có tab Thuế; chỉ nhập kho mới có tab Giá vốn.
  const lineTabDefs = [
    { key: 'goods', label: 'Hàng tiền', columns: goods },
    ...(type === 3 ? [] : [{ key: 'tax', label: 'Thuế', columns: tax }]),
    ...(isStockIn ? [{ key: 'cost', label: 'Giá vốn', columns: cost }] : []),
    { key: 'statistics', label: 'Thống kê', columns: statistics },
  ];
  const lineTabs = lineTabDefs.map((tab, i) => ({ key: tab.key, label: `${i + 1}. ${tab.label}`, children: lineGrid(tab.columns) }));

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
        onValuesChange={handleValuesChange}
      >
        <div className="voucher-title">
          <h2>Chứng từ hàng bán bị trả lại</h2>
          <Form.Item name="type" noStyle>
            {/* [GIẢ ĐỊNH] Chỉ đổi loại khi đang thêm mới. */}
            <Select options={TYPE_OPTIONS} style={{ width: 300 }} disabled={mode !== 'create'} />
          </Form.Item>
        </div>
        <div className="voucher-payment">
          <div className="return-source">
            <LookupSelect<VoucherOption>
              rows={voucherOptions}
              columns={voucherColumns}
              getValue={getVoucherId}
              getLabel={getVoucherNo}
              value={null}
              placeholder="Nhập số HĐ/số CT bán hàng"
              loading={sources.isFetching}
              disabled={readOnly}
              onChange={(voucherId) => addSources(available.filter((s) => s.voucherId === voucherId))}
            />
            <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ bán hàng" disabled={readOnly} onClick={() => setPickingVoucher(true)} />
          </div>
          <Form.Item name="settlement" noStyle>
            <Radio.Group
              options={[
                { value: 'offsetDebt', label: 'Giảm trừ công nợ' },
                { value: 'cash', label: 'Trả lại tiền mặt' },
              ]}
            />
          </Form.Item>
          <Form.Item name="isStockIn" valuePropName="checked" noStyle>
            {/* [GIẢ ĐỊNH] Chỉ đổi khi đang thêm mới. */}
            <Checkbox disabled={mode !== 'create'}>Kiêm phiếu nhập kho</Checkbox>
          </Form.Item>
          <div className="toolbar-spacer" />
          {isStockIn && (
            <>
              <span>Đơn giá nhập kho</span>
              <Form.Item name="priceMode" noStyle>
                <Select options={PRICE_OPTIONS} style={{ width: 200 }} />
              </Form.Item>
            </>
          )}
          <Button size="small" onClick={notReady}>
            KT tình trạng hoạt động DN
          </Button>
        </div>

        <Tabs key={`${type}-${settlement}-${isStockIn}`} size="small" destroyOnHidden items={headerTabs} />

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
        <div />
        <div className="po-totals">
          {total('Tổng tiền hàng', totals.goodsAmount)}
          {total('Tiền thuế GTGT', totals.vatAmount)}
          {total('Tổng chiết khấu', totals.discountAmount)}
          {total('Tổng tiền thanh toán', totals.payableAmount)}
        </div>
      </div>

      {/* Đặt ngoài Form để không bị khóa theo chế độ xem. */}
      {itemModal}
      {addingCustomer && (
        <CustomerFormModal
          onClose={() => setAddingCustomer(false)}
          onSaved={(customer) => {
            form.setFieldsValue({ customerId: customer.id });
            fillCustomer(customer);
          }}
        />
      )}
      {pickingVoucher && (
        <PickSalesVoucherModal
          sources={available.filter((s) => !lines.some((l) => l.salesVoucherLineId === s.id))}
          loading={sources.isFetching}
          initialCustomerId={customerId}
          onPick={addSources}
          onClose={() => setPickingVoucher(false)}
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

/** Ô chọn mã khách hàng hoặc đơn vị. */
function ObjectPicker({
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
  onAdd?: () => void;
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
