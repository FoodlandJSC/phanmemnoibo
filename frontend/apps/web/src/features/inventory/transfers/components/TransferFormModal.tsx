import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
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
  computeTransferLine,
  createEmptyTransferLine,
  splitReferences,
  uid,
  type ItemRow,
  type LotPick,
  type StockTransfer,
  type StockTransferInput,
  type StockTransferLine,
} from '@foodland/shared';
import { EmployeeSelect, useEmployees } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { useWarehouses } from '@/features/catalog/warehouses';
import { lotPickerApi, LotPickerModal } from '@/features/inventory/lot-picker';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { DatePicker, Form, Input, Modal, Spin, Tabs, Toolbar, useAppApi, withAccess, type ToolbarAction } from '@/shared/ui';
import { transfersApi } from '../api/transfersApi';
import { transferColumns, transferTotalRow, type TransferLineRow } from '../config/lineColumns';
import { useDeleteTransfer, useSaveTransfer, useTransfer } from '../hooks/useTransfers';

export type TransferFormMode = 'view' | 'edit' | 'create';

/** Dữ liệu điền sẵn khi thêm mới: nhân bản, hoặc từ Tồn kho (mặt hàng đang chọn). */
export type TransferDraft = Partial<Omit<StockTransferInput, 'lines'>> & {
  lines?: (Partial<StockTransferLine> & Pick<StockTransferLine, 'itemCode'>)[];
  /** Mở sẵn hộp chọn phiếu nhập cho dòng đầu. */
  pickLot?: boolean;
};

type FormValues = Omit<StockTransferInput, 'lines' | 'postingDate' | 'voucherDate' | 'transporterId'> & {
  postingDate: Dayjs;
  voucherDate: Dayjs;
  transporterId?: string | null;
};

/** Phần của dòng phụ thuộc vào phiếu nhập đã chọn. */
const clearedLot = { lotId: null, receiptNo: '', fromWarehouse: '', unitPrice: 0, lotNo: '', expiryDate: null } as const;

interface TransferFormModalProps {
  mode: TransferFormMode;
  /** null khi thêm mới. */
  id: string | null;
  draft?: TransferDraft;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: TransferFormMode) => void;
  onClose: () => void;
}

function TransferFormModalView(props: TransferFormModalProps) {
  // Đổi key để dựng lại form khi chuyển phiếu, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const transfer = useTransfer(creating ? null : props.id);
  const items = useItems();
  const waiting = !items.data || (!creating && (transfer.isFetching || !transfer.data));
  return (
    <Modal open width="min(1500px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <TransferForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : transfer.data}
          items={items.data!}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const TransferFormModal = withAccess(['stockVouchers'], TransferFormModalView);

function initialValues(record?: StockTransfer, draft?: TransferDraft): Partial<FormValues> {
  const source = record ?? draft;
  const day = (iso: string | undefined) => (iso ? dayjs(iso) : dayjs());
  return {
    transferNo: record?.transferNo ?? '',
    postingDate: day(record?.postingDate),
    voucherDate: day(record?.voucherDate),
    transporterId: source?.transporterId ?? null,
    transporterName: source?.transporterName ?? '',
    description: source?.description ?? '',
    referenceNote: source?.referenceNote ?? '',
  };
}

/** [GIẢ ĐỊNH] TK Nợ và TK Có điền sẵn bằng TK kho của hàng (156). */
function fillFromItem(line: StockTransferLine, item: ItemRow): StockTransferLine {
  return {
    ...line,
    ...clearedLot,
    itemId: item.id,
    itemCode: item.code,
    itemName: item.name,
    unit: item.unit,
    debitAccount: item.inventoryAccount,
    creditAccount: item.inventoryAccount,
  };
}

function TransferForm({
  mode,
  record,
  draft,
  items,
  ids = [],
  onNavigate,
  onModeChange,
  onClose,
  onReset,
}: TransferFormModalProps & { record?: StockTransfer; items: ItemRow[]; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const employees = useEmployees();
  const warehouses = useWarehouses();
  const save = useSaveTransfer();
  const remove = useDeleteTransfer();
  const readOnly = mode === 'view';

  const [initial] = useState(() => initialValues(record, draft));
  const [start] = useState(() => {
    if (record) return { lines: record.lines, picking: null as string | null };
    const lines = (draft?.lines ?? []).map((partial) => {
      const item = items.find((i) => i.code === partial.itemCode);
      const base = { ...createEmptyTransferLine(), id: uid() };
      return computeTransferLine({ ...(item ? fillFromItem(base, item) : base), ...partial, ...clearedLot, id: base.id });
    });
    return { lines, picking: draft?.pickLot && lines[0]?.itemId ? lines[0].id : null };
  });
  const [lines, setLines] = useState<StockTransferLine[]>(start.lines);
  const [pickingReference, setPickingReference] = useState(false);
  const [pickingLot, setPickingLot] = useState<string | null>(start.picking);

  useEffect(() => {
    if (record) return;
    void transfersApi.nextNo().then((transferNo) => form.setFieldsValue({ transferNo }));
  }, [record, form]);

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
      warehouseCodes: (warehouses.data ?? []).map((w) => w.code),
      onPickLot: setPickingLot,
    }),
    [readOnly, items, warehouses.data, addItem],
  );
  const columns = useMemo(() => transferColumns(columnOptions), [columnOptions]);

  /** Chọn xong mã hàng, hoặc gõ số vượt phiếu đang lấy, thì mở hộp chọn phiếu nhập. */
  const openLotPicker = async (line: StockTransferLine, field: string, all: StockTransferLine[]) => {
    const item = items.find((i) => i.code === line.itemCode);
    if (!item) return;
    if (field === 'itemCode') setPickingLot(line.id);
    if (field !== 'quantity' || !line.lotId) return;
    const lot = (await lotPickerApi.availableLots(item.id, record?.id)).find((l) => l.id === line.lotId);
    const others = all.filter((l) => l.id !== line.id && l.lotId === line.lotId).reduce((sum, l) => sum + l.quantity, 0);
    if (line.quantity > (lot?.remaining ?? 0) - others) setPickingLot(line.id);
  };

  const handleLinesChange = (next: TransferLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    const updated = next.map((line) => {
      if (line.id !== edited.id) return line;
      let row: StockTransferLine = line;
      if (edited.field === 'itemCode') {
        const item = items.find((i) => i.code === line.itemCode);
        if (item) row = fillFromItem(row, item);
      }
      return computeTransferLine(row);
    });
    setLines(updated);
    const line = updated.find((l) => l.id === edited.id);
    if (line) void openLotPicker(line, edited.field, updated);
  };

  const createLine = (): TransferLineRow => ({ ...createEmptyTransferLine(), id: uid() });

  /** Một dòng lấy từ nhiều phiếu nhập thì tách ra; phần còn thiếu thành dòng chưa chọn phiếu. */
  const applyLots = (lineId: string, picks: LotPick[], shortfall: number) => {
    setLines((current) =>
      current.flatMap((line) => {
        if (line.id !== lineId) return line;
        const split = picks.map(({ lot, quantity }, index) =>
          computeTransferLine({
            ...line,
            id: index === 0 ? line.id : uid(),
            lotId: lot.id,
            receiptNo: lot.receiptNo,
            fromWarehouse: lot.warehouseCode,
            // Đổi lô sang kho khác thì kho nhập cũ có thể trùng kho xuất mới.
            toWarehouse: line.toWarehouse === lot.warehouseCode ? '' : line.toWarehouse,
            unitPrice: lot.unitCost,
            lotNo: lot.lotNo,
            expiryDate: lot.expiryDate,
            quantity,
          }),
        );
        if (shortfall > 0) split.push(computeTransferLine({ ...line, ...clearedLot, id: uid(), quantity: shortfall }));
        return split;
      }),
    );
    if (shortfall > 0) message.warning(`Còn thiếu ${fmtNumber(shortfall)}: chọn thêm phiếu nhập hoặc xóa dòng đó. Không chuyển quá số tồn.`);
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) return void message.error('Phiếu cần có ít nhất một dòng hàng.');
    if (filled.some((l) => !(l.quantity > 0))) return void message.error('Số lượng của các dòng hàng phải lớn hơn 0.');
    if (filled.some((l) => !l.lotId)) return void message.error('Có dòng chưa chọn phiếu nhập để chuyển.');
    if (filled.some((l) => !l.toWarehouse)) return void message.error('Có dòng chưa chọn kho nhập.');
    if (!values.transferNo.trim()) return void message.error('Nhập số chứng từ.');
    if (!values.description.trim()) return void message.error('Nhập diễn giải.');
    const employee = employees.data?.find((e) => e.id === values.transporterId);
    const input: StockTransferInput = {
      ...values,
      transferNo: values.transferNo.trim(),
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      transporterId: employee?.id ?? null,
      transporterName: values.transporterName.trim() || (employee?.name ?? ''),
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu phiếu chuyển kho.');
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
      title: 'Xóa phiếu chuyển kho',
      content: `Bạn có chắc muốn xóa phiếu ${record.transferNo} không? Hàng sẽ trở về kho xuất.`,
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

  return (
    <>
      <Toolbar actions={actions} stacked />
      <Form<FormValues>
        form={form}
        size="small"
        disabled={readOnly}
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '125px' }}
        wrapperCol={{ flex: 1 }}
        className="po-form"
        initialValues={initial}
      >
        <div className="voucher-title">
          <h2>Chuyển kho</h2>
          <span className="stock-detail-title">Xuất chuyển kho nội bộ: hàng đổi kho, tổng tồn không đổi</span>
        </div>

        <div className="po-header voucher-head">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item label="Người vận chuyển">
              <div className="po-row">
                <div className="po-supplier-code">
                  <Form.Item name="transporterId" noStyle>
                    <TransporterPicker
                      disabled={readOnly}
                      onPicked={(picked) => form.setFieldsValue({ transporterName: employees.data?.find((e) => e.id === picked)?.name ?? '' })}
                    />
                  </Form.Item>
                </div>
                <Form.Item name="transporterName" noStyle>
                  <Input aria-label="Tên người vận chuyển" />
                </Form.Item>
              </div>
            </Form.Item>
            <Form.Item name="description" label="Diễn giải" required>
              <Input />
            </Form.Item>
            <Form.Item name="referenceNote" label="Tham chiếu">
              <Input
                readOnly
                variant="borderless"
                suffix={<SearchOutlined title="Chọn chứng từ tham chiếu" onClick={() => !readOnly && setPickingReference(true)} />}
              />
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
            <Form.Item name="transferNo" label="Số chứng từ">
              <Input />
            </Form.Item>
          </fieldset>
        </div>

        <Tabs
          size="small"
          items={[
            {
              key: 'goods',
              label: '1. Hàng tiền',
              children: (
                <EditableListGrid<TransferLineRow>
                  rows={lines}
                  columns={columns}
                  createRow={createLine}
                  onChange={handleLinesChange}
                  readOnly={readOnly}
                  totalRow={transferTotalRow(lines)}
                  height={290}
                />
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

function TransporterPicker({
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
