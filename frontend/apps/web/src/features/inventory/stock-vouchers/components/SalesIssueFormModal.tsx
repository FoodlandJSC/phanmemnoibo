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
  computeSalesLine,
  createEmptySalesLine,
  salesNumberOf,
  splitReferences,
  STOCK_ISSUE_TYPE_LABEL,
  uid,
  type ItemRow,
  type LotPick,
  type SalesVoucher,
  type SalesVoucherInput,
  type SalesVoucherLine,
} from '@foodland/shared';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems } from '@/features/catalog/items';
import { useWarehouses } from '@/features/catalog/warehouses';
import { LotPickerModal } from '@/features/inventory/lot-picker';
import { salesVouchersApi, useSalesVoucher } from '@/features/sales/sales-vouchers';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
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
import {
  salesIssueGoodsColumns,
  salesIssueStatisticColumns,
  salesIssueTotalRow,
  type SalesIssueRow,
} from '../config/salesIssueColumns';
import { useCancelSalesIssue, usePendingSalesIssue, useSaveSalesIssue } from '../hooks/useStockIssues';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type SalesIssueFormMode = 'view' | 'edit' | 'create';

type FormValues = {
  voucherId: string | null;
  customerCode: string;
  customerName: string;
  receiver: string;
  address: string;
  issueReason: string;
  salesPersonId: string | null;
  attached: string;
  referenceNote: string;
  deliveryPlace: string;
  issuePostingDate: Dayjs;
  issueDate: Dayjs;
  issueNo: string;
};

/** [GIẢ ĐỊNH] Mới làm loại Bán hàng và Khác; Sản xuất, Xuất cho chi nhánh chưa dùng. */
const TYPE_OPTIONS = [
  { value: 'sales', label: '1. Bán hàng' },
  { value: 'other', label: STOCK_ISSUE_TYPE_LABEL },
];

const voucherColumns: LookupColumn<SalesVoucher>[] = [
  { title: 'Ngày', width: 90, render: (v) => fmtDate(v.postingDate) },
  { title: 'Số chứng từ', width: 110, render: (v) => salesNumberOf(v) },
  { title: 'Khách hàng', width: 260, render: (v) => v.customerName },
  { title: 'Diễn giải', width: 220, render: (v) => v.description },
];
const getVoucherId = (v: SalesVoucher) => v.id;
const getVoucherNo = (v: SalesVoucher) => salesNumberOf(v);

/** Phần của dòng phụ thuộc vào phiếu nhập đã chọn. */
const clearedLot = { lotId: null, receiptNo: '', unitCost: 0, lotNo: '', expiryDate: null } satisfies Partial<SalesVoucherLine>;

interface SalesIssueFormModalProps {
  mode: SalesIssueFormMode;
  /** Mã chứng từ bán; null khi thêm mới. */
  id: string | null;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: SalesIssueFormMode) => void;
  /** Chọn loại khác trong ô loại phiếu xuất (chỉ khi thêm mới). */
  onSwitchType?: () => void;
  onClose: () => void;
}

function SalesIssueFormModalView(props: SalesIssueFormModalProps) {
  // Đổi key để dựng lại form khi chuyển phiếu, thêm mới hoặc hoãn.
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
        <SalesIssueForm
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

export const SalesIssueFormModal = withAccess(['stockVouchers'], SalesIssueFormModalView);

function SalesIssueForm({
  mode,
  record,
  items,
  ids = [],
  onNavigate,
  onModeChange,
  onSwitchType,
  onClose,
  onReset,
}: SalesIssueFormModalProps & { record?: SalesVoucher; items: ItemRow[]; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const warehouses = useWarehouses();
  const save = useSaveSalesIssue();
  const cancel = useCancelSalesIssue();
  const readOnly = mode === 'view';
  const creating = mode === 'create';

  const pending = usePendingSalesIssue(creating);
  /** Chứng từ bán đang lập phiếu xuất: đã có sẵn khi xem, sửa; chọn ở ô "Nhập CT bán hàng" khi thêm mới. */
  const [source, setSource] = useState<SalesVoucher | undefined>(record);
  const stockIds = useMemo(() => new Set(items.filter((i) => i.type !== 'service').map((i) => i.id)), [items]);
  // Dịch vụ không có tồn kho nên không hiện trên phiếu xuất; vẫn giữ nguyên khi lưu.
  const [lines, setLines] = useState<SalesVoucherLine[]>(() => (record?.lines ?? []).filter((l) => stockIds.has(l.itemId)));
  const [initial] = useState(() => initialValues(record));
  const [pickingReference, setPickingReference] = useState(false);
  const [pickingLot, setPickingLot] = useState<string | null>(null);

  useEffect(() => {
    if (record) return;
    void salesVouchersApi.nextNumbers().then((next) => form.setFieldsValue({ issueNo: next.issueNo }));
  }, [record, form]);

  const pickVoucher = (voucherId: string | null) => {
    const picked = pending.data?.find((v) => v.id === voucherId);
    setSource(picked);
    setLines((picked?.lines ?? []).filter((l) => stockIds.has(l.itemId)).map((l) => computeSalesLine({ ...l, ...clearedLot, waiting: false })));
    form.setFieldsValue({
      customerCode: picked?.customerCode ?? '',
      customerName: picked?.customerName ?? '',
      receiver: picked?.receiver ?? '',
      address: picked?.address ?? '',
      issueReason: picked?.issueReason || 'Xuất kho bán hàng',
      salesPersonId: picked?.salesPersonId ?? null,
      attached: picked?.attached ?? '',
      referenceNote: picked?.referenceNote ?? '',
      deliveryPlace: picked?.deliveryPlace ?? '',
    });
    // Chọn chứng từ bán xong thì ngày phiếu xuất không trước ngày chứng từ đó.
    if (picked) {
      const earliest = dayjs(picked.postingDate);
      const current = form.getFieldValue('issuePostingDate') as Dayjs;
      if (current.isBefore(earliest, 'day')) form.setFieldsValue({ issuePostingDate: earliest, issueDate: dayjs(picked.voucherDate) });
    }
  };

  const columnOptions = useMemo(
    () => ({
      editable: !readOnly,
      warehouseCodes: (warehouses.data ?? []).map((w) => w.code),
      onPickLot: setPickingLot,
    }),
    [readOnly, warehouses.data],
  );
  const goods = useMemo(() => salesIssueGoodsColumns(columnOptions), [columnOptions]);
  const statistics = useMemo(() => salesIssueStatisticColumns(columnOptions), [columnOptions]);

  /** Gõ số vượt phiếu đang lấy thì mở hộp chọn phiếu nhập; ở đây số lượng không sửa nên chỉ còn đổi kho. */
  const handleLinesChange = (next: SalesIssueRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        // Đổi kho thì phiếu nhập đã chọn không còn đúng.
        return computeSalesLine(edited.field === 'warehouseCode' ? { ...line, ...clearedLot } : line);
      }),
    );
  };

  /** Một dòng lấy từ nhiều phiếu nhập thì tách ra; phần còn thiếu thành dòng chưa chọn phiếu. */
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
      void message.warning(`Còn thiếu ${fmtNumber(shortfall)}: đã tách thành dòng riêng. Chọn thêm phiếu nhập hoặc đánh dấu "Chờ hàng về".`);
    }
  };

  const submit = async () => {
    if (!source) return void message.error('Chọn chứng từ bán hàng cần xuất kho.');
    const values = form.getFieldsValue(true) as FormValues;
    if (lines.length === 0) return void message.error('Chứng từ này không có hàng cần xuất kho.');
    if (!values.issueNo.trim()) return void message.error('Nhập số chứng từ.');
    if (lines.some((l) => !l.waiting && !l.lotId)) {
      return void message.error('Có dòng chưa chọn phiếu nhập để xuất. Chọn phiếu nhập hoặc đánh dấu "Chờ hàng về".');
    }
    const { id, ...rest } = source;
    void id;
    const input: SalesVoucherInput = {
      ...rest,
      receiver: values.receiver,
      address: values.address,
      issueReason: values.issueReason,
      salesPersonId: values.salesPersonId,
      attached: values.attached,
      referenceNote: values.referenceNote,
      deliveryPlace: values.deliveryPlace,
      isIssueStock: true,
      issueNo: values.issueNo.trim(),
      issuePostingDate: values.issuePostingDate.format(ISO_DATE),
      issueDate: values.issueDate.format(ISO_DATE),
      // Dòng dịch vụ giữ nguyên, nằm sau các dòng hàng.
      lines: [...lines, ...source.lines.filter((l) => !stockIds.has(l.itemId))],
    };
    try {
      const saved = await save.mutateAsync({ id: source.id, input });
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
      content: `Bạn có chắc muốn xóa phiếu ${record.issueNo} không? Hàng đã xuất sẽ trả lại tồn; chứng từ bán hàng ${salesNumberOf(record)} vẫn giữ, chuyển về "Chưa xuất".`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await cancel.mutateAsync(record.id);
          message.success('Đã xóa phiếu xuất.');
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

  const lotLine = lines.find((l) => l.id === pickingLot);
  const takenByOthers: Record<string, number> = {};
  for (const line of lines) {
    if (line.lotId && line.id !== pickingLot) takenByOthers[line.lotId] = (takenByOthers[line.lotId] ?? 0) + line.quantity;
  }

  const lineGrid = (columns: typeof goods) => (
    <EditableListGrid<SalesIssueRow>
      rows={lines}
      columns={columns}
      createRow={() => ({ ...createEmptySalesLine(), id: uid() })}
      onChange={handleLinesChange}
      readOnly={readOnly}
      fixedRows
      totalRow={salesIssueTotalRow(lines)}
      height={270}
    />
  );

  const voucherRows = readOnly || !creating ? (record ? [record] : []) : (pending.data ?? []);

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
            value="sales"
            style={{ width: 340 }}
            disabled={!creating}
            onChange={(next) => next === 'other' && onSwitchType?.()}
          />
          <div style={{ width: 280 }}>
            <Form.Item name="voucherId" noStyle>
              <VoucherPicker rows={voucherRows} disabled={!creating} loading={creating && pending.isFetching} onPicked={pickVoucher} />
            </Form.Item>
          </div>
        </div>

        <div className="po-header voucher-head">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item label="Khách hàng">
              <div className="po-row">
                <div className="po-supplier-code">
                  <Form.Item name="customerCode" noStyle>
                    <Input aria-label="Mã khách hàng" disabled />
                  </Form.Item>
                </div>
                <Form.Item name="customerName" noStyle>
                  <Input aria-label="Tên khách hàng" disabled />
                </Form.Item>
              </div>
            </Form.Item>
            <Form.Item name="receiver" label="Người nhận">
              <Input />
            </Form.Item>
            <Form.Item name="address" label="Địa chỉ">
              <Input />
            </Form.Item>
            <Form.Item name="issueReason" label="Lý do xuất">
              <Input />
            </Form.Item>
            <div className="po-row">
              <Form.Item name="salesPersonId" label="NV bán hàng">
                <EmployeeSelect disabled={readOnly} />
              </Form.Item>
              <Form.Item name="attached" label="Kèm theo">
                <Input suffix="chứng từ gốc" />
              </Form.Item>
            </div>
            <Form.Item name="referenceNote" label="Tham chiếu">
              <Input
                readOnly
                variant="borderless"
                suffix={<SearchOutlined title="Chọn chứng từ tham chiếu" onClick={() => !readOnly && setPickingReference(true)} />}
              />
            </Form.Item>
            <Form.Item label="Liên kết">
              <LinkedDocs kind="stockSales" id={record?.id} />
            </Form.Item>
          </fieldset>
          <fieldset className="po-box">
            <legend>Chứng từ</legend>
            <Form.Item name="issuePostingDate" label="Ngày hạch toán">
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="issueDate" label="Ngày chứng từ">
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
          exceptVoucherId={source?.id}
          onWaiting={(quantity) =>
            setLines((current) =>
              current.map((l) => (l.id === lotLine.id ? computeSalesLine({ ...l, ...clearedLot, quantity, waiting: true }) : l)),
            )
          }
          onPick={(picks, shortfall) => applyLots(lotLine.id, picks, shortfall)}
          onClose={() => setPickingLot(null)}
        />
      )}
    </>
  );
}

function initialValues(record?: SalesVoucher): Partial<FormValues> {
  const day = (iso: string | undefined) => (iso ? dayjs(iso) : dayjs());
  return {
    voucherId: record?.id ?? null,
    customerCode: record?.customerCode ?? '',
    customerName: record?.customerName ?? '',
    receiver: record?.receiver ?? '',
    address: record?.address ?? '',
    issueReason: record?.issueReason ?? 'Xuất kho bán hàng',
    salesPersonId: record?.salesPersonId ?? null,
    attached: record?.attached ?? '',
    referenceNote: record?.referenceNote ?? '',
    deliveryPlace: record?.deliveryPlace ?? '',
    issuePostingDate: day(record?.issuePostingDate),
    issueDate: day(record?.issueDate),
    issueNo: record?.issueNo ?? '',
  };
}

/** Ô "Nhập CT bán hàng": chọn chứng từ bán chưa xuất. */
function VoucherPicker({
  value,
  onChange,
  onPicked,
  ...props
}: {
  value?: string | null;
  onChange?: (value: string | null) => void;
  onPicked: (value: string | null) => void;
  rows: SalesVoucher[];
  disabled: boolean;
  loading?: boolean;
}) {
  return (
    <LookupSelect
      {...props}
      columns={voucherColumns}
      getValue={getVoucherId}
      getLabel={getVoucherNo}
      placeholder="Nhập CT bán hàng"
      value={value}
      onChange={(next) => {
        onChange?.(next);
        onPicked(next);
      }}
    />
  );
}
