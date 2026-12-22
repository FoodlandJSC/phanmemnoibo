import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ImportOutlined,
  LogoutOutlined,
  MessageOutlined,
  PaperClipOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  UndoOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import { uid, type StockCount, type StockCountInput, type StockCountLine, type StockCountMember } from '@foodland/shared';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { useWarehouses } from '@/features/catalog/warehouses';
import { ReceiptFormModal, stockVouchersApi, type ReceiptDraft, type ReceiptFormMode } from '@/features/inventory/stock-vouchers';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { downloadExcel, excelNumber } from '@/shared/lib/excel';
import { ISO_DATE } from '@/shared/lib/format';
import {
  Button,
  Checkbox,
  DatePicker,
  Form,
  Input,
  Modal,
  Select,
  Tabs,
  Toolbar,
  useAppApi,
  type ToolbarAction,
} from '@/shared/ui';
import { stockCountsApi } from '../api/stockCountsApi';
import { buildCountColumns, countTotalRow, difference, type CountLineRow } from '../config/lineColumns';
import { useBalances, useDeleteStockCount, useSaveStockCount } from '../hooks/useStockCounts';
import { withAccess } from '@/shared/ui';

export type CountFormMode = 'view' | 'edit' | 'create';

interface FormValues {
  countNo: string;
  countDate: Dayjs;
  countTime: string;
  toDate: Dayjs;
  warehouseCode: string;
  purpose: string;
  conclusion: string;
  isProcessed: boolean;
}

const memberColumns: ColDef<StockCountMember>[] = [
  { field: 'name', headerName: 'Họ và tên', width: 220 },
  { field: 'title', headerName: 'Chức danh', width: 160 },
  { field: 'represents', headerName: 'Đại diện', flex: 1, minWidth: 200 },
];

const createMember = (): StockCountMember => ({ id: uid(), name: '', title: '', represents: '' });

interface StockCountFormModalProps {
  mode: CountFormMode;
  record?: StockCount;
  /** Thứ tự đang hiển thị ở danh sách, cho nút Trước / Sau. */
  ids: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: CountFormMode) => void;
  onClose: () => void;
}

function StockCountFormModalView(props: StockCountFormModalProps) {
  // Đổi key để dựng lại form khi chuyển bản ghi, thêm mới hoặc hoãn.
  const [round, setRound] = useState(0);
  // Phiếu nhập mở từ "Lập PN" đặt ngoài form kiểm kê để không bị khóa theo chế độ xem.
  const [receipt, setReceipt] = useState<{ mode: ReceiptFormMode; id: string | null; draft?: ReceiptDraft } | null>(null);
  return (
    <>
      <Modal open width={1180} footer={null} closable={false} maskClosable={false} style={{ top: 16 }}>
        <StockCountForm
          key={`${props.record?.id ?? 'new'}-${round}`}
          {...props}
          onReceipt={(draft) => setReceipt({ mode: 'create', id: null, draft })}
          onReset={() => setRound((n) => n + 1)}
        />
      </Modal>
      {receipt && (
        <ReceiptFormModal
          mode={receipt.mode}
          id={receipt.id}
          draft={receipt.draft}
          onNavigate={(id) => setReceipt((current) => current && { mode: current.mode, id })}
          onModeChange={(mode) => setReceipt((current) => current && { mode, id: mode === 'create' ? null : current.id })}
          onClose={() => setReceipt(null)}
        />
      )}
    </>
  );
}

export const StockCountFormModal = withAccess(['stockCounts'], StockCountFormModalView);

function StockCountForm({
  mode,
  record,
  ids,
  onNavigate,
  onModeChange,
  onClose,
  onReceipt,
  onReset,
}: StockCountFormModalProps & { onReceipt: (draft: ReceiptDraft) => void; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const items = useItems();
  const warehouses = useWarehouses();
  const save = useSaveStockCount();
  const remove = useDeleteStockCount();
  const readOnly = mode === 'view';

  const [lines, setLines] = useState<StockCountLine[]>(record?.lines ?? []);
  const [members, setMembers] = useState<StockCountMember[]>(record?.members ?? []);

  useEffect(() => {
    if (record) return;
    void stockCountsApi.nextNo().then((countNo) => form.setFieldsValue({ countNo }));
  }, [record, form]);

  const toDate = (Form.useWatch('toDate', form) ?? (record ? dayjs(record.toDate) : dayjs())).format(ISO_DATE);
  const formWarehouse = Form.useWatch('warehouseCode', form) ?? record?.warehouseCode ?? '';
  const isProcessed = Form.useWatch('isProcessed', form) ?? record?.isProcessed ?? false;

  const warehouseCodes = useMemo(() => (warehouses.data ?? []).map((w) => w.code), [warehouses.data]);
  const balances = useBalances(toDate, warehouseCodes);

  const { addItem, itemModal } = useQuickAddItem(items.data, (lineId, code) =>
    handleLinesChange(
      lines.map((line) => (line.id === lineId ? { ...line, itemCode: code } : line)),
      { id: lineId, field: 'itemCode' },
    ),
  );
  const columns = useMemo(
    () =>
      buildCountColumns({
        editable: !readOnly,
        items: (items.data ?? []).filter((i) => i.type === 'goods' || i.type === 'product'),
        onAddItem: addItem,
        warehouseCodes: formWarehouse ? [formWarehouse] : warehouseCodes,
      }),
    [readOnly, items.data, formWarehouse, warehouseCodes, addItem],
  );

  const bookOf = (line: StockCountLine) => balances.data?.[`${line.itemCode}|${line.warehouseCode}`] ?? 0;

  /** Đổi hàng hoặc kho thì lấy số tồn theo sổ; đổi số đếm thì tính lại phần còn tốt. */
  const handleLinesChange = (next: CountLineRow[], edited?: { id: string; field: string }) => {
    if (!edited) {
      setLines(next);
      return;
    }
    setLines(
      next.map((line) => {
        if (line.id !== edited.id) return line;
        if (edited.field === 'itemCode' || edited.field === 'warehouseCode') {
          const item = items.data?.find((i) => i.code === line.itemCode);
          // Chọn hàng thì lấy kho ngầm định của hàng như các chứng từ khác, trừ khi đang kiểm kê riêng một kho.
          const warehouseCode = edited.field === 'itemCode' && !formWarehouse ? (item?.warehouseCode ?? line.warehouseCode) : line.warehouseCode;
          const book = bookOf({ ...line, warehouseCode });
          return {
            ...line,
            warehouseCode,
            itemName: item?.name ?? '',
            unit: item?.unit ?? '',
            bookQuantity: book,
            countedQuantity: Math.max(book, 0),
            goodQuantity: Math.max(book, 0),
            poorQuantity: 0,
            lostQuantity: 0,
          };
        }
        const counted = Number(line.countedQuantity) || 0;
        const poor = Number(line.poorQuantity) || 0;
        const lost = Number(line.lostQuantity) || 0;
        return { ...line, countedQuantity: counted, poorQuantity: poor, lostQuantity: lost, goodQuantity: counted - poor - lost };
      }),
    );
  };

  const createLine = (): StockCountLine => ({
    id: uid(),
    itemCode: '',
    itemName: '',
    warehouseCode: formWarehouse || warehouseCodes[0] || '',
    unit: '',
    bookQuantity: 0,
    countedQuantity: 0,
    goodQuantity: 0,
    poorQuantity: 0,
    lostQuantity: 0,
  });

  const refreshBook = () => {
    setLines((current) => current.map((l) => ({ ...l, bookQuantity: bookOf(l) })));
    message.success('Đã lấy lại số tồn theo sổ.');
  };

  const submit = async () => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    const filled = lines.filter((l) => l.itemCode);
    if (filled.length === 0) {
      message.error('Chưa có vật tư, hàng hóa nào.');
      return;
    }
    if (filled.some((l) => l.goodQuantity < 0)) {
      message.error('Kém và mất phẩm chất không được nhiều hơn số theo kiểm kê.');
      return;
    }
    const values = form.getFieldsValue(true) as FormValues;
    const input: StockCountInput = {
      countNo: values.countNo.trim(),
      countDate: values.countDate.format(ISO_DATE),
      countTime: values.countTime,
      toDate: values.toDate.format(ISO_DATE),
      warehouseCode: values.warehouseCode ?? '',
      purpose: values.purpose ?? '',
      conclusion: values.conclusion ?? '',
      isProcessed: values.isProcessed ?? false,
      members: members.filter((m) => m.name),
      lines: filled,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu bảng kiểm kê.');
      onNavigate(saved.id);
      onModeChange('view');
      onReset();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa bảng kiểm kê',
      content: `Bạn có chắc muốn xóa "${record.countNo}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        await remove.mutateAsync(record.id);
        message.success('Đã xóa bảng kiểm kê.');
        onClose();
      },
    });
  };

  const handleExport = () => {
    const countNo = (form.getFieldValue('countNo') as string) ?? '';
    void downloadExcel({
      fileName: `kiem-ke-${countNo}`,
      title: `Kiểm kê vật tư, hàng hóa ${countNo}`,
      columns: [
        { header: 'Mã hàng', width: 140 },
        { header: 'Tên hàng', width: 260 },
        { header: 'Mã kho', width: 100 },
        { header: 'ĐVT', width: 80 },
        { header: 'Theo sổ kế toán', width: 140, align: 'right' },
        { header: 'Theo kiểm kê', width: 140, align: 'right' },
        { header: 'Chênh lệch', width: 130, align: 'right' },
      ],
      rows: lines.map((l) => ({ cells: [l.itemCode, l.itemName, l.warehouseCode, l.unit, excelNumber(l.bookQuantity), excelNumber(l.countedQuantity), excelNumber(difference(l))] })),
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const needForms = () => message.info('Lập phiếu xuất chưa làm: chờ form phiếu xuất kho.');

  /** Hàng thừa so với sổ lập thành phiếu nhập kho "Khác"; mỗi bảng chỉ lập một lần. */
  const createReceipt = async () => {
    if (!record) return;
    const existing = await stockVouchersApi.findByReference(record.countNo);
    if (existing) {
      message.info(`Bảng kiểm kê này đã lập phiếu nhập ${existing.receiptNo}.`);
      return;
    }
    onReceipt({
      type: 'other',
      description: `Nhập hàng thừa theo bảng kiểm kê ${record.countNo}`,
      referenceNote: record.countNo,
      lines: record.lines
        .filter((l) => difference(l) > 0)
        .map((l) => ({ itemCode: l.itemCode, warehouseCode: l.warehouseCode, quantity: difference(l) })),
    });
  };
  const index = record ? ids.indexOf(record.id) : -1;

  const actions: ToolbarAction[] = [
    { key: 'prev', label: 'Trước', icon: <ArrowLeftOutlined />, disabled: !readOnly || index <= 0, onClick: () => onNavigate(ids[index - 1]!) },
    { key: 'next', label: 'Sau', icon: <ArrowRightOutlined />, disabled: !readOnly || index < 0 || index >= ids.length - 1, onClick: () => onNavigate(ids[index + 1]!) },
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, disabled: !readOnly, onClick: () => onModeChange('create') },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: !readOnly, onClick: () => onModeChange('edit') },
    { key: 'save', label: 'Cất', icon: <SaveOutlined />, disabled: readOnly, onClick: () => void submit() },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, disabled: !readOnly || !record, onClick: handleDelete },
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
    { key: 'receipt', label: 'Lập PN', icon: <ImportOutlined />, disabled: !readOnly || isProcessed || !lines.some((l) => difference(l) > 0), onClick: () => void createReceipt() },
    { key: 'issue', label: 'Lập PX', icon: <UploadOutlined />, disabled: !readOnly || isProcessed || !lines.some((l) => difference(l) < 0), onClick: needForms },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: !readOnly, onClick: onReset },
    { key: 'attach', label: 'Đính kèm', icon: <PaperClipOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, onClick: notReady },
    { key: 'feedback', label: 'Góp ý', icon: <MessageOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: readOnly ? <LogoutOutlined /> : <CloseCircleOutlined />, onClick: onClose },
  ];

  const infoTab = (
    <div className="po-header count-tab">
      <fieldset className="po-box">
        <legend>Thông tin chung</legend>
        <Form.Item name="purpose" label="Mục đích">
          <Input />
        </Form.Item>
        <div className="po-row">
          <Form.Item name="warehouseCode" label="Kiểm kê kho" style={{ flex: 1 }}>
            <Select
              options={[
                { value: '', label: '<<Tất cả>>' },
                ...(warehouses.data ?? []).map((w) => ({ value: w.code, label: w.name })),
              ]}
            />
          </Form.Item>
          <Form.Item name="toDate" label="Đến ngày" labelCol={{ flex: '80px' }} rules={[{ required: true, message: 'Chọn ngày' }]}>
            <DatePicker format="DD/MM/YYYY" allowClear={false} />
          </Form.Item>
        </div>
        <Form.Item label="Tham chiếu">
          <Button size="small" onClick={notReady}>
            ...
          </Button>
        </Form.Item>
      </fieldset>
      <fieldset className="po-box">
        <legend>Chứng từ</legend>
        <Form.Item name="countNo" label="Số" rules={[{ required: true, whitespace: true, message: 'Nhập số' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="countDate" label="Ngày" rules={[{ required: true, message: 'Chọn ngày' }]}>
          <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="countTime" label="Giờ">
          <Input />
        </Form.Item>
      </fieldset>
    </div>
  );

  return (
    <>
      <Form<FormValues>
        form={form}
        size="small"
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '96px' }}
        wrapperCol={{ flex: 1 }}
        disabled={readOnly}
        className="po-form"
        initialValues={{
          countNo: record?.countNo ?? '',
          countDate: record ? dayjs(record.countDate) : dayjs(),
          countTime: record?.countTime ?? dayjs().format('HH:mm:ss'),
          toDate: record ? dayjs(record.toDate) : dayjs(),
          warehouseCode: record?.warehouseCode ?? '',
          purpose: record?.purpose ?? '',
          conclusion: record?.conclusion ?? '',
          isProcessed: record?.isProcessed ?? false,
        }}
      >
        {/* Thanh công cụ không bị khóa theo chế độ xem của form. */}
        <Form component={false} disabled={false}>
          <Toolbar actions={actions} stacked />
        </Form>
        <div className="count-title">
          <h2>Bảng kiểm kê vật tư, hàng hóa</h2>
          {isProcessed && <span className="count-stamp">ĐÃ XỬ LÝ CHÊNH LỆCH</span>}
        </div>

        <Tabs
          size="small"
          items={[
            { key: 'info', label: 'Kiểm kê', children: infoTab, forceRender: true },
            {
              key: 'members',
              label: 'Thành viên tham gia',
              forceRender: true,
              children: (
                <div className="count-tab">
                  <EditableListGrid<StockCountMember>
                    rows={members}
                    columns={memberColumns}
                    createRow={createMember}
                    onChange={setMembers}
                    readOnly={readOnly}
                    height={140}
                  />
                </div>
              ),
            },
            {
              key: 'result',
              label: 'Kết quả xử lý',
              forceRender: true,
              children: (
                <div className="count-tab">
                  <Form.Item name="conclusion" label="Kết luận">
                    <Input.TextArea rows={3} />
                  </Form.Item>
                  <Form.Item name="isProcessed" valuePropName="checked" label=" ">
                    <Checkbox>Đã xử lý chênh lệch</Checkbox>
                  </Form.Item>
                </div>
              ),
            },
          ]}
        />

        <div className="count-actions">
          {/* Chưa có ảnh khi tích "Kiểm kê giá trị". */}
          <Checkbox checked={false} onChange={notReady}>
            Kiểm kê giá trị
          </Checkbox>
          <div className="toolbar-spacer" />
          <Button size="small" disabled={readOnly} onClick={refreshBook}>
            Lấy lại số tồn
          </Button>
          <Form component={false} disabled={false}>
            <Button size="small" onClick={handleExport}>
              Xuất excel VTHH
            </Button>
          </Form>
          <Button size="small" disabled={readOnly} onClick={notReady}>
            Nhập excel kết quả
          </Button>
        </div>

        <div className="form-section">1. Vật tư, hàng hóa cần điều chỉnh</div>
        <EditableListGrid<CountLineRow>
          rows={lines}
          columns={columns}
          createRow={createLine}
          onChange={handleLinesChange}
          readOnly={readOnly}
          totalRow={countTotalRow(lines)}
          height={280}
        />
      </Form>
      {itemModal}
    </>
  );
}
