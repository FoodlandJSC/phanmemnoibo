import { useCallback, useEffect, useMemo, useState } from 'react';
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
  computeReceiptLine,
  createEmptyReceiptLine,
  RECEIPT_CREDIT_ACCOUNT,
  STOCK_RECEIPT_TYPE_LABEL,
  type AccountObject,
  type ItemRow,
  type StockReceipt,
  type StockReceiptInput,
  splitReferences,
  uid,
  type StockReceiptLine,
  type StockReceiptType,
} from '@foodland/shared';
import { CustomerFormModal, useCustomers } from '@/features/catalog/customers';
import { EmployeeSelect, useEmployees } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { useSuppliers } from '@/features/catalog/suppliers';
import { useWarehouses } from '@/features/catalog/warehouses';
import { AllocateModal, useUnallocateAction } from '@/features/inventory/waiting';
import { EditableListGrid } from '@/shared/grid';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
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
  type LookupColumn,
  type ToolbarAction,
} from '@/shared/ui';
import { stockVouchersApi } from '../api/stockVouchersApi';
import { draftLines, fillFromItem, type ReceiptDraft } from '../config/draft';
import {
  goodsColumns,
  receiptTotalRow,
  statisticColumns,
  type ReceiptLineRow,
} from '../config/lineColumns';
import {
  useDeleteStockReceipt,
  useReturnableIssues,
  useSaveStockReceipt,
  useStockReceipt,
} from '../hooks/useStockVouchers';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type ReceiptFormMode = 'view' | 'edit' | 'create';

type FormValues = Omit<StockReceiptInput, 'lines' | 'postingDate' | 'voucherDate' | 'objectId'> & {
  postingDate: Dayjs;
  voucherDate: Dayjs;
  objectId?: string | null;
};

const TYPE_OPTIONS = Object.entries(STOCK_RECEIPT_TYPE_LABEL).map(([value, label]) => ({
  value,
  label,
}));
/** [GIẢ ĐỊNH] Ảnh chỉ thấy "Lấy từ giá xuất kho". */
const PRICE_OPTIONS = [
  { value: 'fromIssue', label: 'Lấy từ giá xuất kho' },
  { value: 'manual', label: 'Nhập đơn giá bằng tay' },
];

const objectColumns: LookupColumn<AccountObject>[] = [
  { title: 'Mã đối tượng', width: 110, render: (o) => o.code },
  { title: 'Tên đối tượng', width: 240, render: (o) => o.name },
  { title: 'Địa chỉ', width: 220, render: (o) => o.address },
];
const getId = (o: AccountObject) => o.id;
const getCode = (o: AccountObject) => o.code;

interface ReceiptFormModalProps {
  mode: ReceiptFormMode;
  /** null khi thêm mới. */
  id: string | null;
  /** Dữ liệu điền sẵn khi thêm mới. */
  draft?: ReceiptDraft;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: ReceiptFormMode) => void;
  onClose: () => void;
}

function ReceiptFormModalView(props: ReceiptFormModalProps) {
  // Đổi key để dựng lại form khi chuyển phiếu, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  // Giữ ở ngoài form vì form được dựng lại sau khi lưu.
  const [allocating, setAllocating] = useState<string | null>(null);
  const stopAllocating = useCallback(() => setAllocating(null), []);
  const creating = props.mode === 'create';
  const receipt = useStockReceipt(creating ? null : props.id);
  const items = useItems();
  const waiting = !items.data || (!creating && (receipt.isFetching || !receipt.data));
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
          <ReceiptForm
            key={`${creating ? 'new' : props.id}-${round}`}
            {...props}
            record={creating ? undefined : receipt.data}
            items={items.data!}
            onReset={() => setRound((n) => n + 1)}
            onSaved={setAllocating}
          />
        )}
      </Modal>
      {allocating && <AllocateModal receiptNo={allocating} onClose={stopAllocating} />}
    </>
  );
}

export const ReceiptFormModal = withAccess(['stockVouchers'], ReceiptFormModalView);

function initialValues(record?: StockReceipt, draft?: ReceiptDraft): Partial<FormValues> {
  const source = record ?? draft;
  const day = (iso: string | undefined) => (iso ? dayjs(iso) : dayjs());
  return {
    type: source?.type ?? 'other',
    receiptNo: record?.receiptNo ?? '',
    postingDate: day(record?.postingDate),
    voucherDate: day(record?.voucherDate),
    objectId: source?.objectId ?? null,
    objectName: source?.objectName ?? '',
    deliverer: source?.deliverer ?? '',
    description: source?.description ?? '',
    salesPersonId: source?.salesPersonId ?? null,
    attached: source?.attached ?? '',
    referenceNote: source?.referenceNote ?? '',
    productionOrderNo: source?.productionOrderNo ?? '',
    salesReturnNo: source?.salesReturnNo ?? '',
    priceMode: source?.priceMode ?? 'fromIssue',
  };
}

function ReceiptForm({
  mode,
  record,
  draft,
  items,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
  onSaved,
}: ReceiptFormModalProps & {
  record?: StockReceipt;
  items: ItemRow[];
  onReset: () => void;
  onSaved: (receiptNo: string) => void;
}) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const employees = useEmployees();
  const warehouses = useWarehouses();
  const save = useSaveStockReceipt();
  const remove = useDeleteStockReceipt();
  const unallocateAction = useUnallocateAction(record?.receiptNo, mode !== 'view');
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record, draft));
  const [lines, setLines] = useState<StockReceiptLine[]>(
    () => record?.lines ?? (draft ? draftLines(initial.type!, draft, items) : []),
  );
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [pickingReference, setPickingReference] = useState(false);

  useEffect(() => {
    if (record) return;
    void stockVouchersApi.nextNo().then((receiptNo) => form.setFieldsValue({ receiptNo }));
  }, [record, form]);

  const watched = { form, preserve: true };
  const type = (Form.useWatch('type', watched) ?? initial.type) as StockReceiptType;
  const priceMode = Form.useWatch('priceMode', watched) ?? initial.priceMode;
  const objectId = Form.useWatch('objectId', watched) ?? initial.objectId;
  const issues = useReturnableIssues(!readOnly && type === 'salesReturn');

  const { addItem, itemModal } = useQuickAddItem(items, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );
  const columnOptions = useMemo(
    () => ({
      type,
      editable: !readOnly,
      items: items.filter((i) => i.isActive && (i.type === 'goods' || i.type === 'product')),
      onAddItem: addItem,
      warehouseCodes: (warehouses.data ?? []).map((w) => w.code),
      // Đã chọn khách thì chỉ gợi ý phiếu xuất của khách đó.
      issues: (issues.data ?? []).filter((x) => !objectId || x.customerId === objectId),
    }),
    [type, readOnly, items, warehouses.data, issues.data, objectId, addItem],
  );
  const goods = useMemo(() => goodsColumns(columnOptions), [columnOptions]);
  const statistics = useMemo(() => statisticColumns(columnOptions), [columnOptions]);

  /** Điền giá vốn, kho và hạn dùng của lô đã xuất. */
  const applyIssue = (line: StockReceiptLine, mode_: string | undefined): StockReceiptLine => {
    const issue = issues.data?.find(
      (x) => x.docNo === line.issueNo && x.itemCode === line.itemCode,
    );
    if (!issue) return line;
    return {
      ...line,
      warehouseCode: issue.warehouseCode,
      expiryDate: issue.expiryDate,
      unitPrice: mode_ === 'fromIssue' ? issue.unitCost : line.unitPrice,
    };
  };

  const handleLinesChange = (next: ReceiptLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        let row: StockReceiptLine = line;
        if (edited.field === 'itemCode') {
          const item = items.find((i) => i.code === line.itemCode);
          if (item) row = fillFromItem(row, item);
        }
        if (edited.field === 'issueNo') row = applyIssue(row, priceMode);
        return computeReceiptLine(row);
      }),
    );
  };

  const createLine = (): ReceiptLineRow => ({
    ...createEmptyReceiptLine(),
    id: uid(),
    creditAccount: RECEIPT_CREDIT_ACCOUNT[form.getFieldValue('type') as StockReceiptType],
  });

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) {
      message.error('Phiếu cần có ít nhất một dòng hàng.');
      return;
    }
    if (filled.some((l) => !(l.quantity > 0))) {
      message.error('Số lượng của các dòng hàng phải lớn hơn 0.');
      return;
    }
    if (!values.receiptNo.trim()) {
      message.error('Nhập số chứng từ.');
      return;
    }
    if (values.type !== 'production' && !values.deliverer.trim()) {
      message.error('Nhập người giao hàng.');
      return;
    }
    if (!values.description.trim()) {
      message.error('Nhập diễn giải.');
      return;
    }
    if (values.type === 'salesReturn' && !values.salesPersonId) {
      message.error('Chọn NV bán hàng.');
      return;
    }
    if (values.type === 'salesReturn' && !values.salesReturnNo.trim()) {
      message.error('Nhập số chứng từ hàng bán bị trả lại.');
      return;
    }
    if (values.type === 'production' && !values.productionOrderNo.trim()) {
      message.error('Nhập số lệnh sản xuất.');
      return;
    }
    const object = [
      ...(customers.data ?? []),
      ...(suppliers.data ?? []),
      ...(employees.data ?? []),
    ].find((o) => o.id === values.objectId);
    const input: StockReceiptInput = {
      ...values,
      receiptNo: values.receiptNo.trim(),
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      objectId: object?.id ?? null,
      objectCode: object?.code ?? '',
      objectName:
        values.type === 'production'
          ? (object?.name ?? '')
          : values.objectName.trim() || (object?.name ?? ''),
      salesPersonId: values.type === 'salesReturn' ? (values.salesPersonId ?? null) : null,
      productionOrderNo: values.type === 'production' ? values.productionOrderNo : '',
      salesReturnNo: values.type === 'salesReturn' ? values.salesReturnNo : '',
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu phiếu nhập kho.');
      onSaved(saved.receiptNo);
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
      title: 'Xóa phiếu nhập kho',
      content: `Bạn có chắc muốn xóa phiếu ${record.receiptNo} không?`,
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
    unallocateAction,
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: onReset },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const pickObject = (object: AccountObject | undefined) => {
    form.setFieldsValue(
      type === 'production'
        ? { deliverer: object?.name ?? '' }
        : { objectName: object?.name ?? '' },
    );
    if (type === 'salesReturn')
      form.setFieldsValue({ salesPersonId: object?.salesPersonId ?? null });
  };

  // "Khác": đối tượng có thể là khách hàng, nhà cung cấp hoặc nhân viên.
  const objectRows =
    type === 'salesReturn'
      ? (customers.data ?? [])
      : [
          ...new Map(
            [...(customers.data ?? []), ...(suppliers.data ?? []), ...(employees.data ?? [])].map(
              (o) => [o.id, o],
            ),
          ).values(),
        ];

  const objectField = (
    <Form.Item label={type === 'salesReturn' ? 'Khách hàng' : 'Đối tượng'}>
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="objectId" noStyle>
            <ObjectPicker
              rows={objectRows.filter((o) => o.isActive || o.id === objectId)}
              disabled={readOnly}
              onAdd={type === 'salesReturn' ? () => setAddingCustomer(true) : undefined}
              onPicked={(id) => pickObject(objectRows.find((o) => o.id === id))}
            />
          </Form.Item>
        </div>
        <Form.Item name="objectName" noStyle>
          <Input aria-label="Tên đối tượng" />
        </Form.Item>
      </div>
    </Form.Item>
  );

  const producerField = (
    <Form.Item label="Người giao hàng">
      <div className="po-row">
        <div className="po-supplier-code">
          <Form.Item name="objectId" noStyle>
            <ProducerPicker
              disabled={readOnly}
              onPicked={(id) => pickObject(employees.data?.find((e) => e.id === id))}
            />
          </Form.Item>
        </div>
        <Form.Item name="deliverer" noStyle>
          <Input aria-label="Tên người giao hàng" />
        </Form.Item>
      </div>
    </Form.Item>
  );

  const attached = (
    <Form.Item name="attached" label="Kèm theo">
      <Input suffix="chứng từ gốc" />
    </Form.Item>
  );

  const lineGrid = (columns: ColDef<ReceiptLineRow>[]) => (
    <EditableListGrid<ReceiptLineRow>
      rows={lines}
      columns={columns}
      createRow={createLine}
      onChange={handleLinesChange}
      readOnly={readOnly}
      totalRow={receiptTotalRow(lines)}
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
        onValuesChange={(changed: Partial<FormValues>) => {
          if (changed.type) {
            const account = RECEIPT_CREDIT_ACCOUNT[changed.type];
            form.setFieldsValue({
              objectId: null,
              objectName: '',
              deliverer: '',
              salesPersonId: null,
            });
            setLines((current) =>
              current.map((l) => ({ ...l, creditAccount: account, issueNo: '' })),
            );
          }
          if (changed.priceMode) {
            setLines((current) =>
              current.map((l) => computeReceiptLine(applyIssue(l, changed.priceMode))),
            );
          }
        }}
      >
        <div className="voucher-title">
          <h2>Phiếu nhập kho</h2>
          <Form.Item name="type" noStyle>
            {/* [GIẢ ĐỊNH] Chỉ đổi loại khi đang thêm mới. */}
            <Select options={TYPE_OPTIONS} style={{ width: 300 }} disabled={mode !== 'create'} />
          </Form.Item>
          {type !== 'other' && (
            // Chưa có chức năng lệnh sản xuất, hàng bán trả lại nên số gõ tay.
            <Form.Item
              key={type}
              name={type === 'production' ? 'productionOrderNo' : 'salesReturnNo'}
              noStyle
            >
              <Input
                style={{ width: 250 }}
                placeholder={
                  type === 'production' ? 'Nhập số lệnh sản xuất' : 'Nhập số CT hàng bán bị trả lại'
                }
                suffix={<SearchOutlined onClick={notReady} />}
              />
            </Form.Item>
          )}
        </div>

        <div className="po-header voucher-head">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            {type === 'production' ? producerField : objectField}
            {type !== 'production' && (
              <Form.Item name="deliverer" label="Người giao hàng" required>
                <Input />
              </Form.Item>
            )}
            <Form.Item name="description" label="Diễn giải" required>
              <Input />
            </Form.Item>
            {type === 'salesReturn' ? (
              <div className="po-row">
                <Form.Item name="salesPersonId" label="NV bán hàng" required>
                  <EmployeeSelect disabled={readOnly} />
                </Form.Item>
                {attached}
              </div>
            ) : (
              attached
            )}
            <Form.Item name="referenceNote" label="Tham chiếu">
              <Input
                readOnly
                variant="borderless"
                suffix={
                  <SearchOutlined
                    title="Chọn chứng từ tham chiếu"
                    onClick={() => !readOnly && setPickingReference(true)}
                  />
                }
              />
            </Form.Item>
            <Form.Item label="Liên kết">
              <LinkedDocs kind="stockReceipt" id={record?.id} />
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
            <Form.Item name="receiptNo" label="Số chứng từ">
              <Input />
            </Form.Item>
          </fieldset>
        </div>

        <Tabs
          size="small"
          items={[
            { key: 'goods', label: '1. Hàng tiền', children: lineGrid(goods) },
            { key: 'statistics', label: '2. Thống kê', children: lineGrid(statistics) },
          ]}
          tabBarExtraContent={
            type === 'salesReturn' && (
              <div className="po-currency">
                <span>Đơn giá nhập kho</span>
                <Form.Item name="priceMode" noStyle>
                  <Select options={PRICE_OPTIONS} style={{ width: 200 }} />
                </Form.Item>
              </div>
            )
          }
        />
      </Form>

      {pickingReference && (
        <ReferencePickerModal
          picked={splitReferences(
            (form.getFieldValue('referenceNote') as string | undefined) ?? '',
          )}
          onPick={(added) => {
            const current = splitReferences(
              (form.getFieldValue('referenceNote') as string | undefined) ?? '',
            );
            form.setFieldsValue({ referenceNote: [...current, ...added].join(', ') });
          }}
          onClose={() => setPickingReference(false)}
        />
      )}
      {itemModal}
      {addingCustomer && (
        <CustomerFormModal
          onClose={() => setAddingCustomer(false)}
          onSaved={(customer) => {
            form.setFieldsValue({ objectId: customer.id });
            pickObject(customer);
          }}
        />
      )}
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
  onAdd?: () => void;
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

function ProducerPicker({
  value,
  onChange,
  onPicked,
  disabled,
}: {
  value?: string;
  onChange?: (value: string | null) => void;
  onPicked: (value: string | null) => void;
  disabled: boolean;
}) {
  return (
    <EmployeeSelect
      value={value}
      disabled={disabled}
      onChange={(next) => {
        onChange?.(next);
        onPicked(next);
      }}
    />
  );
}
