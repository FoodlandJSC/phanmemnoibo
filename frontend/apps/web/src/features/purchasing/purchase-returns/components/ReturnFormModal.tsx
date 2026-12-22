import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
import type { ColDef } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  computeReturnLine,
  computeReturnTotals,
  createEmptyReturnLine,
  splitReferences,
  uid,
  type AccountObject,
  type LotPick,
  type PurchaseReturn,
  type PurchaseReturnInput,
  type PurchaseReturnLine,
  type ReturnSettlement,
  type ReturnSource,
} from '@foodland/shared';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { SupplierFormModal, supplierLookupColumns, useSuppliers } from '@/features/catalog/suppliers';
import { useWarehouses } from '@/features/catalog/warehouses';
import { LotPickerModal, lotPickerApi } from '@/features/inventory/lot-picker';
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
  Radio,
  Select,
  Spin,
  Tabs,
  Toolbar,
  useAppApi,
  type LookupColumn,
  type ToolbarAction,
} from '@/shared/ui';
import { purchaseReturnsApi } from '../api/purchaseReturnsApi';
import { goodsColumns, returnTotalRow, statisticColumns, type ReturnLineRow } from '../config/lineColumns';
import {
  useDeletePurchaseReturn,
  usePurchaseReturn,
  useReturnSources,
  useSavePurchaseReturn,
} from '../hooks/usePurchaseReturns';
import { PickPurchaseModal } from './PickPurchaseModal';
import { ReturnInvoiceModal } from './ReturnInvoiceModal';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type ReturnFormMode = 'view' | 'edit' | 'create';

type FormValues = Omit<PurchaseReturnInput, 'lines' | 'postingDate' | 'voucherDate' | 'invoiceDate' | 'listDate' | 'supplierId'> & {
  supplierId?: string;
  postingDate: Dayjs;
  voucherDate: Dayjs;
  invoiceDate: Dayjs | null;
  listDate: Dayjs | null;
};

/** Lô đã chọn không còn đúng thì bỏ. */
const clearedLot = { lotId: null, receiptNo: '', unitCost: 0, lotNo: '', expiryDate: null };
/** Dòng không còn gắn với chứng từ mua. */
const clearedSource = {
  purchaseVoucherLineId: null,
  purchaseVoucherNo: '',
  purchaseInvoiceNo: '',
  purchaseInvoiceDate: null,
  purchaseOrderNo: '',
};

const getId = (s: AccountObject) => s.id;
const getCode = (s: AccountObject) => s.code;
const PAYMENT_OPTIONS = ['TM/CK', 'Tiền mặt', 'Chuyển khoản'].map((value) => ({ value }));

type VoucherOption = Pick<ReturnSource, 'voucherId' | 'voucherNo' | 'voucherDate' | 'supplierName'>;
/** Danh sách xổ xuống của ô "Nhập số CT mua hàng". */
const voucherColumns: LookupColumn<VoucherOption>[] = [
  { title: 'Số chứng từ', width: 120, render: (v) => v.voucherNo },
  { title: 'Ngày chứng từ', width: 120, render: (v) => fmtDate(v.voucherDate) },
  { title: 'Nhà cung cấp', width: 260, render: (v) => v.supplierName },
];
const getVoucherId = (v: VoucherOption) => v.voucherId;
const getVoucherNo = (v: VoucherOption) => v.voucherNo;

interface ReturnFormModalProps {
  mode: ReturnFormMode;
  id: string | null;
  /** Nhân bản từ chứng từ này. */
  draft?: PurchaseReturn;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: ReturnFormMode) => void;
  onClose: () => void;
}

function ReturnFormModalView(props: ReturnFormModalProps) {
  // Đổi key để dựng lại form khi chuyển chứng từ, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const record = usePurchaseReturn(creating ? null : props.id);
  const waiting = !creating && (record.isFetching || !record.data);
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <ReturnForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : record.data}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const ReturnFormModal = withAccess(['purchaseReturns'], ReturnFormModalView);

function initialValues(source?: PurchaseReturn, copying = false): Partial<FormValues> {
  const today = dayjs();
  const day = (iso: string | null | undefined) => (iso && !copying ? dayjs(iso) : today);
  return {
    settlement: source?.settlement ?? 'offsetDebt',
    isStockOut: source?.isStockOut ?? true,
    supplierId: source?.supplierId,
    supplierCode: source?.supplierCode ?? '',
    supplierName: source?.supplierName ?? '',
    supplierAddress: source?.supplierAddress ?? '',
    supplierTaxCode: source?.supplierTaxCode ?? '',
    buyerId: source?.buyerId ?? null,
    attached: source?.attached ?? '',
    referenceNote: copying ? '' : (source?.referenceNote ?? ''),
    postingDate: day(source?.postingDate),
    voucherDate: day(source?.voucherDate),
    issueNo: copying ? '' : (source?.issueNo ?? ''),
    receiver: source?.receiver ?? '',
    issueReason: source?.issueReason ?? '',
    debitNo: copying ? '' : (source?.debitNo ?? ''),
    description: source?.description ?? '',
    cashNo: copying ? '' : (source?.cashNo ?? ''),
    payer: source?.payer ?? '',
    cashReason: source?.cashReason ?? '',
    invoiceForm: source?.invoiceForm ?? '',
    invoiceSeries: source?.invoiceSeries ?? '',
    invoiceNo: copying ? '' : (source?.invoiceNo ?? ''),
    invoiceDate: source && !copying ? (source.invoiceDate ? dayjs(source.invoiceDate) : null) : today,
    invoicePaymentMethod: source?.invoicePaymentMethod ?? 'TM/CK',
    bankAccount: source?.bankAccount ?? '',
    printList: source?.printList ?? false,
    listNo: source?.listNo ?? '',
    listDate: source?.listDate ? dayjs(source.listDate) : null,
    commonItemName: source?.commonItemName ?? '',
    currencyCode: source?.currencyCode ?? 'VND',
    exchangeRate: source?.exchangeRate ?? 1,
  };
}

function ReturnForm({
  mode,
  record,
  draft,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: ReturnFormModalProps & { record?: PurchaseReturn; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const suppliers = useSuppliers();
  const items = useItems();
  const warehouses = useWarehouses();
  const save = useSavePurchaseReturn();
  const remove = useDeletePurchaseReturn();
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record ?? draft, !record && Boolean(draft)));
  // Nhân bản không chép lô và chứng từ mua: số còn trả được đã khác.
  const [lines, setLines] = useState<PurchaseReturnLine[]>(
    () => record?.lines ?? draft?.lines.map((l) => ({ ...l, id: uid(), ...clearedLot, ...clearedSource })) ?? [],
  );
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [pickingReference, setPickingReference] = useState(false);
  const [pickingPurchase, setPickingPurchase] = useState(false);
  const [pickingLot, setPickingLot] = useState<string | null>(null);
  const [showInvoice, setShowInvoice] = useState(false);

  useEffect(() => {
    if (record) return;
    void purchaseReturnsApi.nextNumbers().then((numbers) => form.setFieldsValue(numbers));
  }, [record, form]);

  // preserve: đọc được cả trường nằm ở tab đang không hiển thị.
  const watched = { form, preserve: true };
  const settlement = (Form.useWatch('settlement', watched) ?? initial.settlement) as ReturnSettlement;
  const isStockOut = Form.useWatch('isStockOut', watched) ?? initial.isStockOut ?? true;
  const supplierId = Form.useWatch('supplierId', watched) ?? initial.supplierId;
  const printList = Form.useWatch('printList', watched) ?? initial.printList ?? false;
  const referenceNote = Form.useWatch('referenceNote', watched) ?? initial.referenceNote ?? '';
  const references = splitReferences(referenceNote);
  const sources = useReturnSources(isStockOut, record?.id, !readOnly);

  const cash = settlement === 'cash';
  const debitAccount = () => (form.getFieldValue('settlement') === 'cash' ? '1111' : '331');

  const handleLinesChange = (next: ReturnLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    const updated = next.map((line) => {
      if (line.id !== edited.id) return line;
      let row: PurchaseReturnLine = line;
      if (edited.field === 'itemCode') {
        const item = items.data?.find((i) => i.code === line.itemCode);
        if (item) {
          row = {
            ...row,
            ...clearedLot,
            ...clearedSource,
            itemId: item.id,
            itemName: item.name,
            unit: item.unit,
            warehouseCode: item.warehouseCode ?? row.warehouseCode,
            unitPrice: item.purchasePrice,
            vatRate: item.vatRate ?? 0,
            creditAccount: isStockOut ? item.inventoryAccount : item.expenseAccount,
          };
        }
      }
      if (edited.field === 'warehouseCode') row = { ...row, ...clearedLot };
      return computeReturnLine(row);
    });
    setLines(updated);
    const line = updated.find((l) => l.id === edited.id);
    if (line) void openLotPicker(line, edited.field, updated);
  };

  /** Chọn xong mã hàng, hoặc gõ số vượt phiếu đang lấy, thì mở hộp chọn phiếu nhập. */
  const openLotPicker = async (line: PurchaseReturnLine, field: string, all: PurchaseReturnLine[]) => {
    const item = items.data?.find((i) => i.code === line.itemCode);
    if (!isStockOut || !item || item.type === 'service' || line.purchaseVoucherLineId) return;
    if (field === 'itemCode') setPickingLot(line.id);
    if (field !== 'quantity' || !line.lotId) return;
    const lot = (await lotPickerApi.availableLots(item.id, record?.id)).find((l) => l.id === line.lotId);
    const others = all.filter((l) => l.id !== line.id && l.lotId === line.lotId).reduce((sum, l) => sum + l.quantity, 0);
    if (line.quantity > (lot?.remaining ?? 0) - others) setPickingLot(line.id);
  };

  const { addItem, itemModal } = useQuickAddItem(items.data, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );

  const options = useMemo(
    () => ({
      editable: !readOnly,
      isStockOut,
      settlement,
      items: (items.data ?? []).filter((i) => i.isActive),
      onAddItem: addItem,
      warehouseCodes: (warehouses.data ?? []).map((w) => w.code),
      onPickLot: setPickingLot,
    }),
    [readOnly, isStockOut, settlement, items.data, warehouses.data, addItem],
  );
  const goods = useMemo(() => goodsColumns(options), [options]);
  const statistics = useMemo(() => statisticColumns(options), [options]);
  const totals = computeReturnTotals(lines);

  const createLine = (): ReturnLineRow => ({ ...createEmptyReturnLine(), debitAccount: debitAccount() });

  /** Một dòng lấy từ nhiều phiếu nhập thì tách ra; phần còn thiếu thành dòng chưa chọn phiếu. */
  const applyLots = (lineId: string, picks: LotPick[], shortfall: number) => {
    setLines((current) =>
      current.flatMap((line) => {
        if (line.id !== lineId) return line;
        // Đơn giá trả mặc định là giá mua của chính lô được chọn (vẫn sửa được); dòng dùng đơn vị quy đổi thì giữ giá đang có.
        const mainUnit = items.data?.find((i) => i.id === line.itemId)?.unit === line.unit;
        const rate = Number(form.getFieldValue('exchangeRate')) || 1;
        const split = picks.map(({ lot, quantity }, index) =>
          computeReturnLine({
            ...line,
            id: index === 0 ? line.id : uid(),
            lotId: lot.id,
            receiptNo: lot.receiptNo,
            warehouseCode: lot.warehouseCode,
            unitCost: lot.unitCost,
            lotNo: lot.lotNo,
            expiryDate: lot.expiryDate,
            quantity,
            unitPrice: mainUnit ? Math.round((lot.price / rate) * 100) / 100 : line.unitPrice,
          }),
        );
        if (shortfall > 0) split.push(computeReturnLine({ ...line, ...clearedLot, id: uid(), quantity: shortfall }));
        return split;
      }),
    );
    if (shortfall > 0) {
      message.warning(`Còn thiếu ${fmtNumber(shortfall)}: chọn thêm phiếu nhập hoặc xóa dòng đó. Hàng đã bán thì không trả được.`);
    }
  };

  const fillSupplier = (supplier: AccountObject | undefined) => {
    form.setFieldsValue({
      supplierCode: supplier?.code ?? '',
      supplierName: supplier?.name ?? '',
      supplierAddress: supplier?.address ?? '',
      supplierTaxCode: supplier?.taxCode ?? '',
      bankAccount: supplier?.bankAccounts[0]?.accountNumber ?? '',
      buyerId: supplier?.buyerId ?? form.getFieldValue('buyerId') ?? null,
    });
  };

  /** Đổi nhà cung cấp thì bỏ các dòng đã lấy từ chứng từ mua. */
  const changeSupplier = (id: string | null) => {
    fillSupplier(suppliers.data?.find((s) => s.id === id));
    setLines((current) => current.filter((l) => !l.purchaseVoucherLineId));
  };

  const addSources = (picked: ReturnSource[]) => {
    const first = picked[0];
    if (!first) return;
    const changed = Boolean(supplierId) && supplierId !== first.supplierId;
    form.setFieldsValue({ supplierId: first.supplierId });
    fillSupplier(suppliers.data?.find((s) => s.id === first.supplierId));
    setLines((current) => {
      const kept = current.filter((l) => l.itemCode && !(changed && l.purchaseVoucherLineId));
      const used = new Set(kept.map((l) => l.purchaseVoucherLineId));
      const added = picked
        .filter((s) => !used.has(s.id))
        .map((s) => {
          const item = items.data?.find((i) => i.id === s.itemId);
          return computeReturnLine({
            ...createEmptyReturnLine(),
            itemId: s.itemId,
            itemCode: s.itemCode,
            itemName: s.itemName,
            unit: s.unit,
            warehouseCode: s.warehouseCode,
            debitAccount: debitAccount(),
            creditAccount: (isStockOut ? item?.inventoryAccount : item?.expenseAccount) ?? '',
            quantity: s.available,
            unitPrice: s.unitPrice,
            vatRate: s.vatRate,
            ...(isStockOut
              ? { lotId: s.lotId, receiptNo: s.voucherNo, unitCost: s.unitCost, lotNo: s.lotNo, expiryDate: s.expiryDate }
              : {}),
            purchaseVoucherLineId: s.id,
            purchaseVoucherNo: s.voucherNo,
            purchaseInvoiceNo: s.invoiceNo,
            purchaseInvoiceDate: s.invoiceDate,
            purchaseOrderNo: s.purchaseOrderNo,
          });
        });
      return [...kept, ...added];
    });
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const supplier = suppliers.data?.find((s) => s.id === values.supplierId);
    if (!supplier) {
      message.error('Vui lòng chọn nhà cung cấp.');
      return;
    }
    if (!values.buyerId) {
      message.error('Chọn NV mua hàng.');
      return;
    }
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) {
      message.error('Chứng từ cần có ít nhất một dòng hàng.');
      return;
    }
    const unlinked = filled.find((l) => !l.purchaseVoucherLineId);
    if (unlinked) {
      message.error(`${unlinked.itemCode}: bắt buộc chọn từ chứng từ mua gốc. Bấm kính lúp để chọn.`);
      return;
    }
    const iso = (value: Dayjs | null | undefined) => (value ? value.format(ISO_DATE) : null);
    const isCash = values.settlement === 'cash';
    const input: PurchaseReturnInput = {
      ...values,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: values.supplierName.trim() || supplier.name,
      buyerId: values.buyerId ?? null,
      issueNo: values.isStockOut ? values.issueNo.trim() : '',
      debitNo: !values.isStockOut && !isCash ? values.debitNo.trim() : '',
      cashNo: isCash ? values.cashNo.trim() : '',
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      invoiceDate: iso(values.invoiceDate),
      listDate: values.printList ? iso(values.listDate) : null,
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu chứng từ trả lại hàng mua.');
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
      title: 'Xóa chứng từ trả lại hàng mua',
      content: `Bạn có chắc muốn xóa chứng từ này không?${record.isStockOut ? ' Hàng đã xuất trả sẽ trở lại tồn.' : ''}`,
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
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: onReset },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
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
              onPicked={changeSupplier}
            />
          </Form.Item>
        </div>
        <Form.Item name="supplierName" noStyle>
          <Input aria-label="Tên nhà cung cấp" />
        </Form.Item>
      </div>
    </Form.Item>
  );
  const field = (name: keyof FormValues, label: string) => (
    <Form.Item name={name} label={label}>
      <Input />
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
  const reference = (
    <Form.Item label="Tham chiếu">
      {/* Hóa đơn trả lại: bấm để mở, chỉ ở chế độ xem. */}
      {record?.invoiceNo && readOnly && (
        // Form đang khóa nên liên kết là thẻ a, không bị khóa theo.
        <a className="ref-link" role="button" tabIndex={0} onClick={() => setShowInvoice(true)}>
          {record.invoiceNo}
        </a>
      )}
      <span className="po-refs">{references.join(', ')}</span>
      <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
      <span className="po-refs-linked"><LinkedDocs kind="purchaseReturn" id={record?.id} /></span>
    </Form.Item>
  );

  const box = (children: ReactNode, side: ReactNode, sideTitle = 'Chứng từ') => (
    <div className="po-header voucher-head">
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
  const documentBox = (numberName: 'issueNo' | 'cashNo' | 'debitNo', numberLabel: string) => (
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

  const issueTab = box(
    <>
      {supplierField}
      {field('receiver', 'Người nhận hàng')}
      {field('supplierAddress', 'Địa chỉ')}
      {field('issueReason', 'Lý do xuất')}
      <div className="po-row">
        {buyer}
        {attached}
      </div>
      {reference}
    </>,
    documentBox('issueNo', 'Số phiếu xuất'),
  );
  const debtTab = box(
    <>
      {supplierField}
      {field('description', 'Diễn giải')}
      {buyer}
      {reference}
    </>,
    documentBox('debitNo', 'Số chứng từ'),
  );
  const cashTab = box(
    <>
      {supplierField}
      {field('payer', 'Người nộp')}
      {field('supplierAddress', 'Địa chỉ')}
      {field('cashReason', 'Lý do nộp')}
      <div className="po-row">
        {buyer}
        {attached}
      </div>
      {reference}
    </>,
    documentBox('cashNo', 'Số phiếu thu'),
  );
  const invoiceTab = box(
    <>
      {supplierField}
      {field('supplierAddress', 'Địa chỉ')}
      <div className="po-row">
        {field('supplierTaxCode', 'Mã số thuế')}
        {field('bankAccount', 'TK ngân hàng')}
      </div>
      <Form.Item name="invoicePaymentMethod" label="Hình thức TT">
        <AutoComplete options={PAYMENT_OPTIONS} />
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
    ...(isStockOut ? [{ key: 'issue', label: 'Phiếu xuất', children: issueTab }] : []),
    ...(!isStockOut && !cash ? [{ key: 'debt', label: 'Chứng từ giảm công nợ', children: debtTab }] : []),
    ...(cash ? [{ key: 'cash', label: 'Phiếu thu', children: cashTab }] : []),
    { key: 'invoice', label: 'Hóa đơn', children: invoiceTab },
  ];

  const lineGrid = (columns: ColDef<ReturnLineRow>[]) => (
    <EditableListGrid<ReturnLineRow>
      // Đổi loại thì dựng lại lưới để đúng thứ tự cột.
      key={String(isStockOut)}
      rows={lines}
      columns={columns}
      createRow={createLine}
      onChange={handleLinesChange}
      readOnly={readOnly}
      totalRow={returnTotalRow(lines)}
      height={230}
    />
  );
  const otherTab = (
    <div className="return-other">
      <Form.Item name="printList" valuePropName="checked" noStyle>
        <Checkbox>In kèm bảng kê</Checkbox>
      </Form.Item>
      <Form.Item name="listNo" label="Số">
        <Input disabled={readOnly || !printList} />
      </Form.Item>
      <Form.Item name="listDate" label="Ngày">
        <DatePicker format="DD/MM/YYYY" disabled={readOnly || !printList} />
      </Form.Item>
      <Form.Item name="commonItemName" label="Tên mặt hàng chung" className="return-other-name">
        <Input disabled={readOnly || !printList} />
      </Form.Item>
    </div>
  );
  const lineTabs = [
    { key: 'goods', label: '1. Hàng tiền', children: lineGrid(goods) },
    ...(isStockOut ? [] : [{ key: 'statistics', label: '2. Thống kê', children: lineGrid(statistics) }]),
    { key: 'other', label: isStockOut ? '2. Khác' : '3. Khác', children: otherTab },
  ];

  const total = (label: string, value: number) => (
    <div className="po-total-item">
      <span className="po-total-label">{label}</span>
      <span className="po-total-value">{fmtNumber(value)}</span>
    </div>
  );

  const available = sources.data ?? [];
  // Đã chọn nhà cung cấp thì danh sách chỉ còn chứng từ của họ.
  const voucherOptions = [
    ...new Map(available.filter((s) => !supplierId || s.supplierId === supplierId).map((s) => [s.voucherId, s])).values(),
  ];
  const lotLine = lines.find((l) => l.id === pickingLot);
  const takenByOthers: Record<string, number> = {};
  for (const line of lines) {
    if (line.lotId && line.id !== pickingLot) takenByOthers[line.lotId] = (takenByOthers[line.lotId] ?? 0) + line.quantity;
  }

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
          if ('settlement' in changed) {
            const account = changed.settlement === 'cash' ? '1111' : '331';
            setLines((current) => current.map((l) => ({ ...l, debitAccount: account })));
          }
          if ('isStockOut' in changed) {
            // Dòng lấy theo chứng từ mua và lô không còn đúng khi đổi cách trả.
            setLines((current) =>
              current.map((l) => {
                const item = items.data?.find((i) => i.id === l.itemId);
                const account = changed.isStockOut ? item?.inventoryAccount : item?.expenseAccount;
                return { ...l, ...clearedLot, ...clearedSource, creditAccount: account ?? l.creditAccount };
              }),
            );
          }
        }}
      >
        <div className="voucher-title">
          <h2>Chứng từ trả lại hàng mua</h2>
        </div>
        <div className="voucher-payment">
          <div className="return-source">
            <LookupSelect<VoucherOption>
              rows={voucherOptions}
              columns={voucherColumns}
              getValue={getVoucherId}
              getLabel={getVoucherNo}
              value={null}
              placeholder="Nhập số CT mua hàng"
              loading={sources.isFetching}
              disabled={readOnly}
              onChange={(voucherId) => addSources(available.filter((s) => s.voucherId === voucherId))}
            />
            <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ mua hàng" disabled={readOnly} onClick={() => setPickingPurchase(true)} />
          </div>
          <Form.Item name="settlement" noStyle>
            <Radio.Group
              options={[
                { value: 'offsetDebt', label: 'Giảm trừ công nợ' },
                { value: 'cash', label: 'Thu tiền mặt' },
              ]}
            />
          </Form.Item>
          <Form.Item name="isStockOut" valuePropName="checked" noStyle>
            {/* [GIẢ ĐỊNH] Chỉ đổi khi đang thêm mới. */}
            <Checkbox disabled={mode !== 'create'}>Trả lại hàng trong kho</Checkbox>
          </Form.Item>
          <div className="toolbar-spacer" />
          <Button size="small" onClick={notReady}>
            KT tình trạng hoạt động DN
          </Button>
        </div>

        <Tabs key={`${isStockOut}-${settlement}`} size="small" destroyOnHidden items={headerTabs} />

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
          {total('Tổng tiền thanh toán', totals.payableAmount)}
        </div>
      </div>

      {/* Đặt ngoài Form để không bị khóa theo chế độ xem. */}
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
      {pickingPurchase && (
        <PickPurchaseModal
          sources={available.filter((s) => !lines.some((l) => l.purchaseVoucherLineId === s.id))}
          loading={sources.isFetching}
          initialSupplierId={supplierId}
          onPick={addSources}
          onClose={() => setPickingPurchase(false)}
        />
      )}
      {pickingReference && (
        <ReferencePickerModal
          picked={references}
          onPick={(added) => form.setFieldsValue({ referenceNote: [...references, ...added].join(', ') })}
          onClose={() => setPickingReference(false)}
        />
      )}
      {lotLine && (
        <LotPickerModal
          key={lotLine.id}
          itemId={lotLine.itemId}
          itemCode={lotLine.itemCode}
          itemName={lotLine.itemName}
          currentLotId={lotLine.lotId}
          needed={lotLine.quantity}
          taken={takenByOthers}
          exceptVoucherId={record?.id}
          exceptKind="purchaseReturn"
          onPick={(picks, shortfall) => applyLots(lotLine.id, picks, shortfall)}
          onClose={() => setPickingLot(null)}
        />
      )}
      {showInvoice && record && (
        <ReturnInvoiceModal record={record} onSaved={onReset} onClose={() => setShowInvoice(false)} />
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
