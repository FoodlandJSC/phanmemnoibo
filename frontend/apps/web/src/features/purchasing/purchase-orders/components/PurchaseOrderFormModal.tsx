import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FileAddOutlined,
  FileTextOutlined,
  MailOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  ToolOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { CellValueChangedEvent, ColDef, RowClickedEvent } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  computeLine,
  computeTotals,
  createEmptyPurchaseOrderLine,
  isManualPurchaseOrderStatus,
  PURCHASE_ORDER_STATUS_LABEL,
  resolvePurchaseOrderStatus,
  uid,
  type PurchaseOrderInput,
  type PurchaseOrderLine,
  type PurchaseOrderStatus,
  type AccountObject,
} from '@foodland/shared';
import { EmployeeSelect } from '@/features/catalog/employees';
import { useItems, useQuickAddItem } from '@/features/catalog/items';
import { PaymentTermSelect } from '@/features/catalog/payment-terms';
import { SupplierFormModal, supplierLookupColumns, useSuppliers } from '@/features/catalog/suppliers';
import { useWarehouses } from '@/features/catalog/warehouses';
import { DataGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import {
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
  type ToolbarAction,
} from '@/shared/ui';
import { purchaseOrdersApi } from '../api/purchaseOrdersApi';
import { buildLineColumns, buildLineTotalRow } from '../config/lineColumns';
import { useDeletePurchaseOrder, usePurchaseOrder, useSavePurchaseOrder } from '../hooks/usePurchaseOrders';
import { withAccess } from '@/shared/ui';
import { LinkedDocs } from '@/features/vouchers/linked-docs';

export type FormMode = 'create' | 'edit' | 'view';

interface FormValues {
  supplierId?: string;
  supplierName: string;
  supplierAddress: string;
  supplierTaxCode: string;
  description: string;
  buyerId: string | null;
  paymentTerm: string | null;
  creditDays: number | null;
  orderNo: string;
  orderDate: Dayjs;
  deliveryDate: Dayjs | null;
  status: PurchaseOrderStatus;
  currencyCode: string;
  exchangeRate: number;
  deliveryPlace: string;
  otherTerms: string;
}

const EMPTY_VALUES = {
  supplierId: undefined,
  supplierName: '',
  supplierAddress: '',
  supplierTaxCode: '',
  description: '',
  buyerId: null,
  paymentTerm: null,
  creditDays: null,
  deliveryDate: null,
  status: 'pending',
  currencyCode: 'VND',
  exchangeRate: 1,
  deliveryPlace: '',
  otherTerms: '',
} satisfies Partial<FormValues>;

const getId = (supplier: AccountObject) => supplier.id;
const getCode = (supplier: AccountObject) => supplier.code;

const LINES_DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false, sortable: false };

/** Dòng "Bấm vào đây để thêm mới" ở cuối lưới, không thuộc dữ liệu đơn hàng. */
const ADD_ROW: PurchaseOrderLine = { ...createEmptyPurchaseOrderLine(), id: '__add__' };

const TITLE: Record<FormMode, string> = {
  create: 'Thêm Đơn mua hàng',
  edit: 'Sửa Đơn mua hàng',
  view: 'Đơn mua hàng',
};

interface PurchaseOrderFormModalProps {
  mode: FormMode;
  /** Đơn đang xem/sửa; với "create" là đơn được nhân bản (null = form trống). */
  id: string | null;
  /** Đổi mỗi lần chuyển đơn hoặc chuyển chế độ để form khởi tạo lại. */
  formKey: number;
  /** Thứ tự các đơn trên lưới danh sách, dùng cho nút Trước/Sau. */
  siblingIds: string[];
  onOpen: (mode: FormMode, id?: string | null) => void;
  onClose: () => void;
}

/**
 * Vỏ Modal. Nội dung form nằm ở component con để useForm luôn gắn với một <Form> đã được render.
 * Trang cha giữ Modal mở và đổi `formKey` khi cần khởi tạo lại form.
 */
function PurchaseOrderFormModalView({ formKey, ...props }: PurchaseOrderFormModalProps) {
  return (
    <Modal
      open
      title={TITLE[props.mode]}
      width="min(1500px, 97vw)"
      footer={null}
      maskClosable={false}
      onCancel={props.onClose}
      style={{ top: 12 }}
    >
      <PurchaseOrderForm key={formKey} {...props} />
    </Modal>
  );
}

export const PurchaseOrderFormModal = withAccess(['purchaseOrders'], PurchaseOrderFormModalView);

function PurchaseOrderForm({
  mode,
  id,
  siblingIds,
  onOpen,
  onClose,
}: Omit<PurchaseOrderFormModalProps, 'formKey'>) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const readOnly = mode === 'view';

  const suppliers = useSuppliers();
  const items = useItems();
  const warehouses = useWarehouses();
  const order = usePurchaseOrder(id);
  const save = useSavePurchaseOrder();
  const remove = useDeletePurchaseOrder();

  const [lines, setLines] = useState<PurchaseOrderLine[]>(() => [createEmptyPurchaseOrderLine()]);
  const [initializing, setInitializing] = useState(true);
  const [addingSupplier, setAddingSupplier] = useState(false);

  const startNew = useCallback(async () => {
    const orderNo = await purchaseOrdersApi.nextOrderNo();
    form.resetFields();
    form.setFieldsValue({ ...EMPTY_VALUES, orderNo, orderDate: dayjs() });
    setLines([createEmptyPurchaseOrderLine()]);
  }, [form]);

  // Khởi tạo một lần: form trống cho "Thêm", hoặc nạp đơn đã có cho "Sửa"/"Chi tiết"/"Nhân bản".
  const loadedOrder = order.data;
  const isCopy = mode === 'create' && id !== null;
  useEffect(() => {
    if (mode === 'create' && id === null) {
      void startNew().finally(() => setInitializing(false));
      return;
    }
    if (!loadedOrder) return;
    form.setFieldsValue({
      supplierId: loadedOrder.supplierId,
      supplierName: loadedOrder.supplierName,
      supplierAddress: loadedOrder.supplierAddress,
      supplierTaxCode: loadedOrder.supplierTaxCode,
      description: loadedOrder.description,
      buyerId: loadedOrder.buyerId,
      paymentTerm: loadedOrder.paymentTerm,
      creditDays: loadedOrder.creditDays,
      orderNo: loadedOrder.orderNo,
      orderDate: dayjs(loadedOrder.orderDate),
      deliveryDate: loadedOrder.deliveryDate ? dayjs(loadedOrder.deliveryDate) : null,
      status: loadedOrder.status,
      currencyCode: loadedOrder.currencyCode,
      exchangeRate: loadedOrder.exchangeRate,
      deliveryPlace: loadedOrder.deliveryPlace,
      otherTerms: loadedOrder.otherTerms,
    });
    if (!isCopy) {
      setLines(loadedOrder.lines);
      setInitializing(false);
      return;
    }
    // [GIẢ ĐỊNH] Nhân bản: giữ thông tin và dòng hàng; số đơn mới, ngày đơn là hôm nay,
    // bỏ ngày giao, ngày dự kiến nhận, số lượng nhận và trạng thái đặt tay.
    setLines(loadedOrder.lines.map((line) => ({ ...line, id: uid(), receivedQuantity: 0, expectedDate: null })));
    void purchaseOrdersApi
      .nextOrderNo()
      .then((orderNo) => {
        form.setFieldsValue({ orderNo, orderDate: dayjs(), deliveryDate: null, status: 'pending' });
      })
      .finally(() => setInitializing(false));
  }, [mode, id, isCopy, loadedOrder, form, startNew]);

  const removeLine = useCallback((lineId: string) => {
    setLines((prev) => prev.filter((line) => line.id !== lineId));
  }, []);

  const itemList = items.data;
  const warehouseList = warehouses.data;
  const { addItem, itemModal } = useQuickAddItem(itemList, (lineId, code) => {
    const line = lines.find((l) => l.id === lineId);
    if (line) applyLine({ ...line, itemCode: code }, true);
  });
  const columns = useMemo(
    () =>
      buildLineColumns({
        editable: !readOnly,
        // Mặt hàng đã ngừng theo dõi không còn trong ô chọn.
        items: itemList?.filter((item) => item.isActive),
        onAddItem: addItem,
        warehouseCodes: warehouseList?.map((warehouse) => warehouse.code),
        onRemove: readOnly ? undefined : removeLine,
      }),
    [readOnly, itemList, warehouseList, removeLine, addItem],
  );
  const totals = useMemo(() => computeTotals(lines), [lines]);

  const rowData = useMemo(() => (readOnly ? lines : [...lines, ADD_ROW]), [readOnly, lines]);

  const totalRow = useMemo(() => [buildLineTotalRow(lines)], [lines]);

  const fillSupplier = (supplier: AccountObject | undefined) => {
    // Dùng setFieldsValue: setFieldValue làm rc-field-form báo nhầm "circular references".
    form.setFieldsValue({
      supplierName: supplier?.name ?? '',
      supplierAddress: supplier?.address ?? '',
      supplierTaxCode: supplier?.taxCode ?? '',
    });
    // Điều khoản, số ngày nợ, nhân viên lấy theo hồ sơ nếu hồ sơ có; không có thì giữ nguyên.
    if (supplier?.paymentTerm) {
      form.setFieldsValue({ paymentTerm: supplier.paymentTerm, creditDays: supplier.creditDays });
    }
    if (supplier?.buyerId) form.setFieldsValue({ buyerId: supplier.buyerId });
  };

  const handleSupplierChange = (supplierId: string | null) => {
    fillSupplier(suppliers.data?.find((s) => s.id === supplierId));
  };

  const handleSupplierAdded = (supplier: AccountObject) => {
    form.setFieldsValue({ supplierId: supplier.id });
    fillSupplier(supplier);
  };

  // NCC đã ngừng theo dõi không còn trong danh sách chọn, trừ khi đơn đang dùng.
  const currentSupplierId = Form.useWatch('supplierId', form);
  const supplierRows = (suppliers.data ?? []).filter((s) => s.isActive || s.id === currentSupplierId);

  const applyLine = (source: PurchaseOrderLine, itemChanged: boolean) => {
    let row: PurchaseOrderLine = { ...source };
    if (itemChanged) {
      const code = String(row.itemCode ?? '').trim().toLowerCase();
      const item = itemList?.find((i) => i.code.toLowerCase() === code);
      if (item) {
        row = {
          ...row,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          unitPrice: item.purchasePrice,
          vatRate: item.vatRate ?? 0,
          // [GIẢ ĐỊNH] Chọn hàng thì điền Kho ngầm định của hàng.
          warehouseCode: item.warehouseCode ?? row.warehouseCode,
        };
      }
    }
    const computed = computeLine({ ...row, expectedDate: row.expectedDate || null });
    setLines((prev) => prev.map((line) => (line.id === computed.id ? computed : line)));
  };

  const handleCellValueChanged = (event: CellValueChangedEvent<PurchaseOrderLine>) =>
    applyLine(event.data, event.colDef.field === 'itemCode');

  const addLine = () => setLines((prev) => [...prev, createEmptyPurchaseOrderLine()]);

  const handleRowClicked = (event: RowClickedEvent<PurchaseOrderLine>) => {
    if (event.data?.id === ADD_ROW.id) addLine();
  };

  // Tình trạng: mức tự tính theo số lượng đã nhận, cộng mức người mua tự đặt.
  const autoStatus: PurchaseOrderStatus =
    mode !== 'create' && loadedOrder ? resolvePurchaseOrderStatus(null, loadedOrder.lines) : 'pending';
  const manualChoices: PurchaseOrderStatus[] = autoStatus === 'completed' ? ['cancelled'] : ['inProgress', 'cancelled'];
  const statusOptions = [...new Set<PurchaseOrderStatus>([autoStatus, ...manualChoices])].map((value) => ({
    value,
    label: PURCHASE_ORDER_STATUS_LABEL[value],
  }));
  const voucherNos = mode === 'create' ? [] : (loadedOrder?.voucherNos ?? []);

  const buildInput = async (): Promise<PurchaseOrderInput | null> => {
    let values: FormValues;
    try {
      values = await form.validateFields();
    } catch {
      return null;
    }

    const supplier = suppliers.data?.find((s) => s.id === values.supplierId);
    if (!supplier) {
      message.error('Vui lòng chọn nhà cung cấp.');
      return null;
    }

    // Các ô đánh dấu * không được để trống.
    if (!values.buyerId) {
      message.error('Chọn NV mua hàng.');
      return null;
    }
    if (!values.paymentTerm) {
      message.error('Chọn điều khoản thanh toán.');
      return null;
    }
    if (values.creditDays === null || values.creditDays === undefined) {
      message.error('Nhập số ngày được nợ.');
      return null;
    }
    if (!(values.supplierAddress ?? '').trim()) {
      message.error('Nhập địa chỉ nhà cung cấp.');
      return null;
    }
    if (!(values.supplierTaxCode ?? '').trim()) {
      message.error('Nhập mã số thuế nhà cung cấp.');
      return null;
    }

    // Bỏ các dòng trống (chưa nhập mã hàng, tên hàng và số lượng).
    const filled = lines.filter((l) => l.itemCode || l.itemName || l.quantity > 0);
    if (filled.length === 0) {
      message.error('Đơn hàng cần có ít nhất một dòng hàng.');
      return null;
    }
    if (filled.some((l) => !(l.quantity > 0))) {
      message.error('Số lượng của các dòng hàng phải lớn hơn 0.');
      return null;
    }

    return {
      orderNo: values.orderNo.trim(),
      orderDate: values.orderDate.format(ISO_DATE),
      deliveryDate: values.deliveryDate ? values.deliveryDate.format(ISO_DATE) : null,
      supplierId: supplier.id,
      supplierCode: supplier.code,
      supplierName: values.supplierName?.trim() || supplier.name,
      supplierAddress: values.supplierAddress ?? '',
      supplierTaxCode: values.supplierTaxCode ?? '',
      description: values.description ?? '',
      buyerId: values.buyerId ?? null,
      paymentTerm: values.paymentTerm ?? null,
      creditDays: values.creditDays ?? null,
      currencyCode: values.currencyCode,
      exchangeRate: values.exchangeRate,
      deliveryPlace: values.deliveryPlace ?? '',
      otherTerms: values.otherTerms ?? '',
      cukcukNo: mode === 'edit' ? (loadedOrder?.cukcukNo ?? '') : '',
      // Chỉ lưu khi người mua chọn khác mức tự tính.
      manualStatus: values.status !== autoStatus && isManualPurchaseOrderStatus(values.status) ? values.status : null,
      lines: filled.map(computeLine),
    };
  };

  const submit = async (andNew: boolean) => {
    const input = await buildInput();
    if (!input) return;
    try {
      await save.mutateAsync({ id: mode === 'edit' ? (id ?? undefined) : undefined, input });
      message.success('Đã lưu đơn mua hàng.');
      if (andNew) {
        onOpen('create');
      } else {
        onClose();
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được đơn hàng.');
    }
  };

  // [GIẢ ĐỊNH] "Hoãn": bỏ những gì đang nhập; đang sửa thì quay về xem đơn đã lưu.
  const handleUndo = () => {
    modal.confirm({
      title: 'Hoãn',
      content: 'Bỏ các thay đổi chưa cất?',
      okText: 'Bỏ thay đổi',
      cancelText: 'Không',
      onOk: () => onOpen(mode === 'edit' ? 'view' : 'create', id),
    });
  };

  const handleDelete = () => {
    if (!id) return;
    modal.confirm({
      title: 'Xóa đơn mua hàng',
      content: `Bạn có chắc muốn xóa đơn hàng ${loadedOrder?.orderNo ?? ''} không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(id);
          message.success('Đã xóa đơn mua hàng.');
          onClose();
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được đơn hàng.');
        }
      },
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');

  const editing = !readOnly;
  const index = id ? siblingIds.indexOf(id) : -1;
  const previousId = index > 0 ? siblingIds[index - 1] : undefined;
  const nextId = index >= 0 ? siblingIds[index + 1] : undefined;
  const loading = initializing || (mode !== 'create' && order.isLoading);

  // Nút và trạng thái sáng/tắt theo thanh công cụ form của MISA.
  const actions: ToolbarAction[] = [
    { key: 'prev', label: 'Trước', icon: <ArrowLeftOutlined />, disabled: editing || !previousId, onClick: () => onOpen('view', previousId) },
    { key: 'next', label: 'Sau', icon: <ArrowRightOutlined />, disabled: editing || !nextId, onClick: () => onOpen('view', nextId) },
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, disabled: editing, onClick: () => onOpen('create') },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: editing, onClick: () => onOpen('edit', id) },
    { key: 'save', label: 'Cất', icon: <SaveOutlined />, disabled: readOnly || loading || save.isPending, onClick: () => void submit(false) },
    ...(mode === 'create'
      ? [{ key: 'save-new', label: 'Cất và Thêm', icon: <FileAddOutlined />, disabled: loading || save.isPending, onClick: () => void submit(true) }]
      : []),
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, disabled: editing, onClick: handleDelete },
    { key: 'undo', label: 'Hoãn', icon: <UndoOutlined />, disabled: readOnly, onClick: handleUndo },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: notReady },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    { key: 'send', label: 'Gửi email, Zalo', icon: <MailOutlined />, disabled: editing, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const linesTab = (
    <>
      <div className="po-lines">
        <DataGrid<PurchaseOrderLine>
          rowData={rowData}
          columnDefs={columns}
          defaultColDef={LINES_DEFAULT_COL_DEF}
          getRowId={(params) => params.data.id}
          pinnedBottomRowData={totalRow}
          isFullWidthRow={(params) => params.rowNode.data?.id === ADD_ROW.id}
          fullWidthCellRenderer={AddRow}
          onRowClicked={handleRowClicked}
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          onCellValueChanged={handleCellValueChanged}
        />
      </div>
    </>
  );

  const otherTab = (
    <div className="po-other">
      {/* [GIẢ ĐỊNH] MISA là ô chọn nhưng chưa rõ danh sách lấy từ đâu, tạm cho nhập tay. */}
      <Form.Item name="deliveryPlace" label="Địa điểm giao hàng">
        <Input />
      </Form.Item>
      <Form.Item name="otherTerms" label="Điều khoản khác">
        <Input.TextArea rows={3} />
      </Form.Item>
    </div>
  );

  return (
    <Spin spinning={loading}>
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
      >
        <div className="po-header">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item label="Nhà cung cấp" required>
              <div className="po-row">
                <Form.Item name="supplierId" noStyle rules={[{ required: true, message: 'Chọn nhà cung cấp' }]}>
                  <SupplierField
                    rows={supplierRows}
                    loading={suppliers.isLoading}
                    disabled={readOnly}
                    onAdd={() => setAddingSupplier(true)}
                    onPicked={handleSupplierChange}
                  />
                </Form.Item>
                <Form.Item name="supplierName" noStyle>
                  <Input aria-label="Tên nhà cung cấp" />
                </Form.Item>
              </div>
              <Form.Item noStyle shouldUpdate>
                {() => <div className="po-error">{form.getFieldError('supplierId')[0]}</div>}
              </Form.Item>
            </Form.Item>
            <Form.Item name="supplierAddress" label="Địa chỉ" required>
              <Input />
            </Form.Item>
            <Form.Item name="supplierTaxCode" label="Mã số thuế" required>
              <Input />
            </Form.Item>
            <Form.Item name="description" label="Diễn giải" >
              <Input />
            </Form.Item>
            <div className="po-row po-row-terms">
              <Form.Item name="buyerId" label="NV mua hàng" className="po-buyer" required>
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
            {/* Các chứng từ mua tham chiếu tới đơn; lập tham chiếu từ phía chứng từ mua. */}
            <Form.Item label="Tham chiếu">
              <span className="po-refs">{voucherNos.join(', ')}</span>
              <span className="po-refs-linked"><LinkedDocs kind="purchaseOrder" id={mode === 'create' ? null : loadedOrder?.id} /></span>
            </Form.Item>
          </fieldset>

          <fieldset className="po-box">
            <legend>Đơn hàng</legend>
            <Form.Item name="orderDate" label="Ngày đơn hàng" rules={[{ required: true, message: 'Chọn ngày' }]}>
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="orderNo" label="Số đơn hàng" rules={[{ required: true, message: 'Nhập số đơn hàng' }]}>
              <Input />
            </Form.Item>
            <Form.Item
              name="status"
              label="Tình trạng"
              tooltip="Tự cập nhật theo số lượng đã nhận trên chứng từ mua. Chọn tay khi đang thực hiện hoặc hủy bỏ."
            >
              <Select options={statusOptions} />
            </Form.Item>
            <Form.Item name="deliveryDate" label="Ngày giao hàng">
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
          </fieldset>
        </div>

        <Tabs
          size="small"
          items={[
            { key: 'lines', label: '1. Hàng tiền', children: linesTab, forceRender: true },
            { key: 'other', label: '2. Khác', children: otherTab, forceRender: true },
          ]}
          tabBarExtraContent={
            <div className="po-currency">
              <span>Loại tiền</span>
              {/* Mới có VND; thêm ngoại tệ khi có yêu cầu. */}
              <Form.Item name="currencyCode" noStyle>
                <Select style={{ width: 90 }} options={[{ value: 'VND', label: 'VND' }]} />
              </Form.Item>
              <span>Tỷ giá</span>
              <Form.Item name="exchangeRate" noStyle>
                <InputNumber disabled style={{ width: 100 }} />
              </Form.Item>
            </div>
          }
        />
      </Form>

      <div className="po-totals">
        <TotalItem label="Tổng tiền hàng" value={totals.goodsAmount} />
        <TotalItem label="Tiền thuế" value={totals.vatAmount} />
        <TotalItem label="Tiền chiết khấu" value={totals.discountAmount} />
        <TotalItem label="Tổng tiền thanh toán" value={totals.payableAmount} />
      </div>

      {/* Đặt ngoài <Form> của đơn hàng để hai form không dính nhau. */}
      {itemModal}
      {addingSupplier && (
        <SupplierFormModal onClose={() => setAddingSupplier(false)} onSaved={handleSupplierAdded} />
      )}
    </Spin>
  );
}

function AddRow() {
  return <div className="po-add-row">Bấm vào đây để thêm mới</div>;
}

/** Ô chọn mã NCC; chọn xong tự điền tên, địa chỉ, mã số thuế. */
function SupplierField({
  value,
  onChange,
  onPicked,
  ...props
}: {
  value?: string;
  onChange?: (value: string | null) => void;
  onPicked: (value: string | null) => void;
  rows: AccountObject[];
  loading: boolean;
  disabled: boolean;
  onAdd: () => void;
}) {
  return (
    <div className="po-supplier-code">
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
    </div>
  );
}

function TotalItem({ label, value }: { label: string; value: number }) {
  return (
    <div className="po-total-item">
      <span className="po-total-label">{label}</span>
      <span className="po-total-value">{fmtNumber(value)}</span>
    </div>
  );
}
