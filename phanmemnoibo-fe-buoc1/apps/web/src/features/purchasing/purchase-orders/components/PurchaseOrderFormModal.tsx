import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CellValueChangedEvent, ColDef } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  computeLine,
  computeTotals,
  createEmptyPurchaseOrderLine,
  PURCHASE_ORDER_STATUS_LABEL,
  type PurchaseOrderInput,
  type PurchaseOrderLine,
  type PurchaseOrderStatus,
} from '@foodland/shared';
import { useItems } from '@/features/catalog/items';
import { useSuppliers } from '@/features/catalog/suppliers';
import { DataGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, Col, DatePicker, Form, Input, Modal, Row, Select, Spin, useAppApi } from '@/shared/ui';
import { purchaseOrdersApi } from '../api/purchaseOrdersApi';
import { buildLineColumns } from '../config/lineColumns';
import { usePurchaseOrder, useSavePurchaseOrder } from '../hooks/usePurchaseOrders';

export type FormMode = 'create' | 'edit' | 'view';

interface FormValues {
  supplierId?: string;
  supplierAddress: string;
  orderNo: string;
  orderDate: Dayjs;
  deliveryDate: Dayjs | null;
  status: PurchaseOrderStatus;
  description: string;
}

const LINES_DEFAULT_COL_DEF: ColDef = { filter: false, floatingFilter: false, sortable: false };

const STATUS_OPTIONS = (Object.keys(PURCHASE_ORDER_STATUS_LABEL) as PurchaseOrderStatus[]).map((value) => ({
  value,
  label: PURCHASE_ORDER_STATUS_LABEL[value],
}));

const TITLE: Record<FormMode, string> = {
  create: 'Thêm Đơn mua hàng',
  edit: 'Sửa Đơn mua hàng',
  view: 'Đơn mua hàng',
};

interface PurchaseOrderFormModalProps {
  mode: FormMode;
  id: string | null;
  onClose: () => void;
}

/**
 * Vỏ Modal. Nội dung form nằm ở component con để useForm luôn gắn với một <Form> đã được render.
 * Trang cha mount component này khi mở và đổi `key` mỗi lần mở để form luôn khởi tạo mới.
 */
export function PurchaseOrderFormModal({ mode, id, onClose }: PurchaseOrderFormModalProps) {
  return (
    <Modal
      open
      title={TITLE[mode]}
      width="min(1100px, 95vw)"
      footer={null}
      maskClosable={false}
      onCancel={onClose}
      style={{ top: 24 }}
    >
      <PurchaseOrderForm mode={mode} id={id} onClose={onClose} />
    </Modal>
  );
}

function PurchaseOrderForm({ mode, id, onClose }: PurchaseOrderFormModalProps) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const readOnly = mode === 'view';

  const suppliers = useSuppliers();
  const items = useItems();
  const order = usePurchaseOrder(mode === 'create' ? null : id);
  const save = useSavePurchaseOrder();

  const [lines, setLines] = useState<PurchaseOrderLine[]>(() => [createEmptyPurchaseOrderLine()]);
  const [initializing, setInitializing] = useState(true);

  const startNew = useCallback(async () => {
    const orderNo = await purchaseOrdersApi.nextOrderNo();
    form.resetFields();
    form.setFieldsValue({
      orderNo,
      orderDate: dayjs(),
      deliveryDate: null,
      status: 'pending',
      supplierAddress: '',
      description: '',
    });
    setLines([createEmptyPurchaseOrderLine()]);
  }, [form]);

  // Khởi tạo một lần: form trống cho "Thêm", hoặc nạp đơn đã có cho "Sửa"/"Chi tiết".
  const loadedOrder = order.data;
  useEffect(() => {
    if (mode === 'create') {
      void startNew().finally(() => setInitializing(false));
      return;
    }
    if (!loadedOrder) return;
    form.setFieldsValue({
      supplierId: loadedOrder.supplierId,
      supplierAddress: loadedOrder.supplierAddress,
      orderNo: loadedOrder.orderNo,
      orderDate: dayjs(loadedOrder.orderDate),
      deliveryDate: loadedOrder.deliveryDate ? dayjs(loadedOrder.deliveryDate) : null,
      status: loadedOrder.status,
      description: loadedOrder.description,
    });
    setLines(loadedOrder.lines.length > 0 ? loadedOrder.lines : [createEmptyPurchaseOrderLine()]);
    setInitializing(false);
  }, [mode, loadedOrder, form, startNew]);

  const itemList = items.data;
  const columns = useMemo(
    () => buildLineColumns({ editable: !readOnly, itemCodes: itemList?.map((item) => item.code) }),
    [readOnly, itemList],
  );
  const totals = useMemo(() => computeTotals(lines), [lines]);

  const supplierOptions = useMemo(
    () => suppliers.data?.map((s) => ({ value: s.id, label: `${s.code} - ${s.name}` })) ?? [],
    [suppliers.data],
  );

  const handleSupplierChange = (supplierId: string) => {
    const supplier = suppliers.data?.find((s) => s.id === supplierId);
    // Dùng setFieldsValue: setFieldValue làm rc-field-form báo nhầm "circular references".
    form.setFieldsValue({ supplierAddress: supplier?.address ?? '' });
  };

  const handleCellValueChanged = (event: CellValueChangedEvent<PurchaseOrderLine>) => {
    let row: PurchaseOrderLine = { ...event.data };
    if (event.colDef.field === 'itemCode') {
      const code = String(row.itemCode ?? '').trim().toLowerCase();
      const item = itemList?.find((i) => i.code.toLowerCase() === code);
      if (item) {
        row = {
          ...row,
          itemCode: item.code,
          itemName: item.name,
          unit: item.unit,
          unitPrice: item.purchasePrice,
          vatRate: item.vatRate,
        };
      }
    }
    const computed = computeLine(row);
    setLines((prev) => prev.map((line) => (line.id === computed.id ? computed : line)));
  };

  const addLine = () => setLines((prev) => [...prev, createEmptyPurchaseOrderLine()]);

  const removeLastLine = () => setLines((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));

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
      supplierName: supplier.name,
      supplierAddress: values.supplierAddress ?? '',
      description: values.description ?? '',
      status: values.status,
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
        await startNew();
      } else {
        onClose();
      }
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được đơn hàng.');
    }
  };

  const loading = initializing || (mode !== 'create' && order.isLoading);

  return (
    <Spin spinning={loading}>
      <Form<FormValues> form={form} layout="vertical" size="small" disabled={readOnly}>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="supplierId" label="Nhà cung cấp" rules={[{ required: true, message: 'Chọn nhà cung cấp' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Chọn nhà cung cấp"
                options={supplierOptions}
                loading={suppliers.isLoading}
                onChange={handleSupplierChange}
              />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="orderNo" label="Số đơn hàng" rules={[{ required: true, message: 'Nhập số đơn hàng' }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="status" label="Tình trạng">
              <Select options={STATUS_OPTIONS} />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="supplierAddress" label="Địa chỉ">
              <Input />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="orderDate" label="Ngày đơn hàng" rules={[{ required: true, message: 'Chọn ngày' }]}>
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col span={6}>
            <Form.Item name="deliveryDate" label="Ngày giao hàng">
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={12}>
          <Col span={24}>
            <Form.Item name="description" label="Diễn giải">
              <Input />
            </Form.Item>
          </Col>
        </Row>
      </Form>

      <div className="po-section-title">Hàng tiền</div>
      {!readOnly && (
        <div className="po-lines-toolbar">
          <Button size="small" onClick={addLine}>
            Thêm dòng
          </Button>
          <Button size="small" onClick={removeLastLine} disabled={lines.length <= 1}>
            Xóa dòng cuối
          </Button>
        </div>
      )}
      <div className="po-lines">
        <DataGrid<PurchaseOrderLine>
          rowData={lines}
          columnDefs={columns}
          defaultColDef={LINES_DEFAULT_COL_DEF}
          getRowId={(params) => params.data.id}
          singleClickEdit
          stopEditingWhenCellsLoseFocus
          onCellValueChanged={handleCellValueChanged}
        />
      </div>

      <div className="po-totals">
        <TotalItem label="Tổng tiền hàng" value={totals.goodsAmount} />
        <TotalItem label="Tiền chiết khấu" value={totals.discountAmount} />
        <TotalItem label="Tiền thuế GTGT" value={totals.vatAmount} />
        <TotalItem label="Tổng tiền thanh toán" value={totals.payableAmount} />
      </div>

      <div className="po-footer">
        {readOnly ? (
          <Button onClick={onClose}>Đóng</Button>
        ) : (
          <>
            <Button type="primary" loading={save.isPending} onClick={() => void submit(false)}>
              Cất
            </Button>
            {mode === 'create' && (
              <Button loading={save.isPending} onClick={() => void submit(true)}>
                Cất và Thêm
              </Button>
            )}
            <Button onClick={onClose}>Hủy bỏ</Button>
          </>
        )}
      </div>
    </Spin>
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
