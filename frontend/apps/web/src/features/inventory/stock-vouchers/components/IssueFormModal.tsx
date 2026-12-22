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
  computeIssueLine,
  createEmptyIssueLine,
  ISSUE_DEBIT_ACCOUNT,
  splitReferences,
  STOCK_ISSUE_TYPE_LABEL,
  uid,
  type AccountObject,
  type ItemRow,
  type LotPick,
  type StockIssueDoc,
  type StockIssueDocInput,
  type StockIssueLine,
} from '@foodland/shared';
import { useCustomers } from '@/features/catalog/customers';
import { useEmployees } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { useSuppliers } from '@/features/catalog/suppliers';
import { lotPickerApi, LotPickerModal } from '@/features/inventory/lot-picker';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import {
  DatePicker,
  Form,
  Input,
  LookupSelect,
  Modal,
  Select,
  Spin,
  Tabs,
  Toolbar,
  useAppApi,
  withAccess,
  type LookupColumn,
  type ToolbarAction,
} from '@/shared/ui';
import { stockIssuesApi } from '../api/stockIssuesApi';
import { issueGoodsColumns, issueStatisticColumns, issueTotalRow, type IssueLineRow } from '../config/issueColumns';
import { useDeleteStockIssue, useSaveStockIssue, useStockIssue } from '../hooks/useStockIssues';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type IssueFormMode = 'view' | 'edit' | 'create';

/** Dữ liệu điền sẵn khi thêm mới (nhân bản). */
export type IssueDraft = Partial<Omit<StockIssueDocInput, 'lines'>> & { lines?: StockIssueLine[] };

type FormValues = Omit<StockIssueDocInput, 'lines' | 'postingDate' | 'voucherDate' | 'objectId'> & {
  postingDate: Dayjs;
  voucherDate: Dayjs;
  objectId?: string | null;
};

/** [GIẢ ĐỊNH] Mới làm loại Bán hàng và Khác; Sản xuất, Xuất cho chi nhánh chưa dùng. */
const TYPE_OPTIONS = [
  { value: 'sales', label: '1. Bán hàng' },
  { value: 'other', label: STOCK_ISSUE_TYPE_LABEL },
];

const objectColumns: LookupColumn<AccountObject>[] = [
  { title: 'Mã đối tượng', width: 110, render: (o) => o.code },
  { title: 'Tên đối tượng', width: 240, render: (o) => o.name },
  { title: 'Địa chỉ', width: 220, render: (o) => o.address },
];
const getId = (o: AccountObject) => o.id;
const getCode = (o: AccountObject) => o.code;

/** Phần của dòng phụ thuộc vào phiếu nhập đã chọn. */
const clearedLot = { lotId: null, receiptNo: '', warehouseCode: '', unitPrice: 0, lotNo: '', expiryDate: null } as const;

interface IssueFormModalProps {
  mode: IssueFormMode;
  /** null khi thêm mới. */
  id: string | null;
  draft?: IssueDraft;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: IssueFormMode) => void;
  /** Chọn loại khác trong ô loại phiếu xuất (chỉ khi thêm mới). */
  onSwitchType?: () => void;
  onClose: () => void;
}

function IssueFormModalView(props: IssueFormModalProps) {
  // Đổi key để dựng lại form khi chuyển phiếu, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const doc = useStockIssue(creating ? null : props.id);
  const items = useItems();
  const waiting = !items.data || (!creating && (doc.isFetching || !doc.data));
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <IssueForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : doc.data}
          items={items.data!}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const IssueFormModal = withAccess(['stockVouchers'], IssueFormModalView);

function initialValues(record?: StockIssueDoc, draft?: IssueDraft): Partial<FormValues> {
  const source = record ?? draft;
  const day = (iso: string | undefined) => (iso ? dayjs(iso) : dayjs());
  return {
    issueNo: record?.issueNo ?? '',
    postingDate: day(record?.postingDate),
    voucherDate: day(record?.voucherDate),
    objectId: source?.objectId ?? null,
    objectName: source?.objectName ?? '',
    receiver: source?.receiver ?? '',
    address: source?.address ?? '',
    reason: source?.reason ?? '',
    attached: source?.attached ?? '',
    referenceNote: source?.referenceNote ?? '',
    deliveryPlace: source?.deliveryPlace ?? '',
  };
}

function IssueForm({
  mode,
  record,
  draft,
  items,
  ids = [],
  onNavigate,
  onModeChange,
  onSwitchType,
  onClose,
  onReset,
}: IssueFormModalProps & { record?: StockIssueDoc; items: ItemRow[]; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const employees = useEmployees();
  const save = useSaveStockIssue();
  const remove = useDeleteStockIssue();
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record, draft));
  // Nhân bản không chép lô: số còn lại đã khác, phải chọn lại.
  const [lines, setLines] = useState<StockIssueLine[]>(
    () => record?.lines ?? draft?.lines?.map((l) => ({ ...l, id: uid(), ...clearedLot })) ?? [],
  );
  const [pickingReference, setPickingReference] = useState(false);
  const [pickingLot, setPickingLot] = useState<string | null>(null);

  useEffect(() => {
    if (record) return;
    void stockIssuesApi.nextNo().then((issueNo) => form.setFieldsValue({ issueNo }));
  }, [record, form]);

  const objectId = Form.useWatch('objectId', { form, preserve: true }) ?? initial.objectId;

  const objectRows = useMemo(
    () => [...new Map([...(customers.data ?? []), ...(suppliers.data ?? []), ...(employees.data ?? [])].map((o) => [o.id, o])).values()],
    [customers.data, suppliers.data, employees.data],
  );

  const { addItem, itemModal } = useQuickAddItem(items, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );

  const columnOptions = useMemo(
    () => ({
      editable: !readOnly,
      items: items.filter((i) => i.isActive && (i.type === 'goods' || i.type === 'product')),
      onAddItem: addItem,
      onPickLot: setPickingLot,
    }),
    [readOnly, items, addItem],
  );
  const goods = useMemo(() => issueGoodsColumns(columnOptions), [columnOptions]);
  const statistics = useMemo(() => issueStatisticColumns(columnOptions), [columnOptions]);

  /** Chọn xong mã hàng, hoặc gõ số vượt phiếu đang lấy, thì mở hộp chọn phiếu nhập. */
  const openLotPicker = async (line: StockIssueLine, field: string, all: StockIssueLine[]) => {
    const item = items.find((i) => i.code === line.itemCode);
    if (!item) return;
    if (field === 'itemCode') setPickingLot(line.id);
    if (field !== 'quantity' || !line.lotId) return;
    const lot = (await lotPickerApi.availableLots(item.id, record?.id)).find((l) => l.id === line.lotId);
    const others = all.filter((l) => l.id !== line.id && l.lotId === line.lotId).reduce((sum, l) => sum + l.quantity, 0);
    if (line.quantity > (lot?.remaining ?? 0) - others) setPickingLot(line.id);
  };

  const handleLinesChange = (next: IssueLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    const updated = next.map((line) => {
      if (line.id !== edited.id) return line;
      let row: StockIssueLine = line;
      if (edited.field === 'itemCode') {
        const item = items.find((i) => i.code === line.itemCode);
        if (item) {
          row = {
            ...row,
            ...clearedLot,
            itemId: item.id,
            itemCode: item.code,
            itemName: item.name,
            unit: item.unit,
            creditAccount: item.inventoryAccount,
          };
        }
      }
      return computeIssueLine(row);
    });
    setLines(updated);
    const line = updated.find((l) => l.id === edited.id);
    if (line) void openLotPicker(line, edited.field, updated);
  };

  const createLine = (): IssueLineRow => ({ ...createEmptyIssueLine(), id: uid(), debitAccount: ISSUE_DEBIT_ACCOUNT });

  /** Một dòng lấy từ nhiều phiếu nhập thì tách ra; phần còn thiếu thành dòng chưa chọn phiếu. */
  const applyLots = (lineId: string, picks: LotPick[], shortfall: number) => {
    setLines((current) =>
      current.flatMap((line) => {
        if (line.id !== lineId) return line;
        const split = picks.map(({ lot, quantity }, index) =>
          computeIssueLine({
            ...line,
            id: index === 0 ? line.id : uid(),
            lotId: lot.id,
            receiptNo: lot.receiptNo,
            warehouseCode: lot.warehouseCode,
            unitPrice: lot.unitCost,
            lotNo: lot.lotNo,
            expiryDate: lot.expiryDate,
            quantity,
          }),
        );
        if (shortfall > 0) split.push(computeIssueLine({ ...line, ...clearedLot, id: uid(), quantity: shortfall }));
        return split;
      }),
    );
    if (shortfall > 0) message.warning(`Còn thiếu ${fmtNumber(shortfall)}: chọn thêm phiếu nhập hoặc xóa dòng đó. Phiếu xuất không được xuất quá tồn.`);
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) return void message.error('Phiếu cần có ít nhất một dòng hàng.');
    if (filled.some((l) => !(l.quantity > 0))) return void message.error('Số lượng của các dòng hàng phải lớn hơn 0.');
    if (filled.some((l) => !l.lotId)) return void message.error('Có dòng chưa chọn phiếu nhập để xuất.');
    if (!values.issueNo.trim()) return void message.error('Nhập số chứng từ.');
    if (!values.receiver.trim()) return void message.error('Nhập người nhận.');
    if (!values.reason.trim()) return void message.error('Nhập lý do xuất.');
    const object = objectRows.find((o) => o.id === values.objectId);
    const input: StockIssueDocInput = {
      ...values,
      issueNo: values.issueNo.trim(),
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      objectId: object?.id ?? null,
      objectCode: object?.code ?? '',
      objectName: values.objectName.trim() || (object?.name ?? ''),
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu phiếu xuất kho.');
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
      title: 'Xóa phiếu xuất kho',
      content: `Bạn có chắc muốn xóa phiếu ${record.issueNo} không? Hàng đã xuất sẽ trả lại tồn.`,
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

  const pickObject = (picked: string | null) => {
    const object = objectRows.find((o) => o.id === picked);
    form.setFieldsValue({ objectName: object?.name ?? '', address: object?.address ?? form.getFieldValue('address') ?? '' });
  };

  const lotLine = lines.find((l) => l.id === pickingLot);
  const takenByOthers: Record<string, number> = {};
  for (const line of lines) {
    if (line.lotId && line.id !== pickingLot) takenByOthers[line.lotId] = (takenByOthers[line.lotId] ?? 0) + line.quantity;
  }

  const lineGrid = (columns: typeof goods) => (
    <EditableListGrid<IssueLineRow>
      rows={lines}
      columns={columns}
      createRow={createLine}
      onChange={handleLinesChange}
      readOnly={readOnly}
      totalRow={issueTotalRow(lines)}
      height={270}
    />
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
          <h2>Phiếu xuất kho</h2>
          <Select
            options={TYPE_OPTIONS}
            value="other"
            style={{ width: 340 }}
            disabled={mode !== 'create'}
            onChange={(next) => next === 'sales' && onSwitchType?.()}
          />
        </div>

        <div className="po-header voucher-head">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item label="Đối tượng">
              <div className="po-row">
                <div className="po-supplier-code">
                  <Form.Item name="objectId" noStyle>
                    <ObjectPicker rows={objectRows.filter((o) => o.isActive || o.id === objectId)} disabled={readOnly} onPicked={pickObject} />
                  </Form.Item>
                </div>
                <Form.Item name="objectName" noStyle>
                  <Input aria-label="Tên đối tượng" />
                </Form.Item>
              </div>
            </Form.Item>
            <Form.Item name="receiver" label="Người nhận" required>
              <Input />
            </Form.Item>
            <Form.Item name="address" label="Địa chỉ">
              <Input />
            </Form.Item>
            <Form.Item name="reason" label="Lý do xuất" required>
              <Input />
            </Form.Item>
            <Form.Item name="attached" label="Kèm theo">
              <Input suffix="chứng từ gốc" />
            </Form.Item>
            <Form.Item name="referenceNote" label="Tham chiếu">
              <Input
                readOnly
                variant="borderless"
                suffix={<SearchOutlined title="Chọn chứng từ tham chiếu" onClick={() => !readOnly && setPickingReference(true)} />}
              />
            </Form.Item>
            <Form.Item label="Liên kết">
              <LinkedDocs kind="stockIssue" id={record?.id} />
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
            <Form.Item name="issueNo" label="Số chứng từ">
              <Input />
            </Form.Item>
          </fieldset>
        </div>

        <Tabs
          size="small"
          items={[
            { key: 'goods', label: '1. Hàng tiền', children: lineGrid(goods) },
            { key: 'statistics', label: '2. Thống kê', children: lineGrid(statistics) },
            {
              key: 'other',
              label: '3. Khác',
              children: (
                <Form.Item name="deliveryPlace" label="Địa điểm giao hàng" labelCol={{ flex: '140px' }}>
                  <Input />
                </Form.Item>
              ),
            },
          ]}
        />
      </Form>

      {pickingReference && (
        <ReferencePickerModal
          picked={splitReferences((form.getFieldValue('referenceNote') as string | undefined) ?? '')}
          onPick={(added) => {
            const current = splitReferences((form.getFieldValue('referenceNote') as string | undefined) ?? '');
            form.setFieldsValue({ referenceNote: [...current, ...added].join(', ') });
          }}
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
          exceptKind="issue"
          onPick={(picks, shortfall) => applyLots(lotLine.id, picks, shortfall)}
          onClose={() => setPickingLot(null)}
        />
      )}
      {itemModal}
    </>
  );
}

function ObjectPicker({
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
}) {
  return (
    <LookupSelect
      {...props}
      columns={objectColumns}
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
