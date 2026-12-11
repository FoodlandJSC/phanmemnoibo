import { useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  FileTextOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  ToolOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { computeReturnTotals, returnNumberOf, type PurchaseReturn } from '@foodland/shared';
import { useEmployees } from '@/features/catalog/employees';
import { DataGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Checkbox, DatePicker, Form, Input, Modal, Tabs, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { invoiceColumns, returnTotalRow, type ReturnLineRow } from '../config/lineColumns';
import { useSavePurchaseReturn } from '../hooks/usePurchaseReturns';
import { withAccess } from '@/shared/ui';

const COL_DEF = { filter: false, floatingFilter: false, sortable: false };

interface ReturnInvoiceModalProps {
  record: PurchaseReturn;
  onSaved: () => void;
  onClose: () => void;
}

/**
 * "Hóa đơn trả lại hàng mua", mở từ ô Tham chiếu của chứng từ trả lại.
 * [GIẢ ĐỊNH] "Sửa" chỉ đổi thông tin hóa đơn; dòng hàng sửa ở chứng từ trả lại.
 */
function ReturnInvoiceModalView({ record, onSaved, onClose }: ReturnInvoiceModalProps) {
  const { message } = useAppApi();
  const [form] = Form.useForm();
  const [editing, setEditing] = useState(false);
  const employees = useEmployees();
  const save = useSavePurchaseReturn();
  const totals = computeReturnTotals(record.lines);
  const initial = {
    supplierName: record.supplierName,
    supplierAddress: record.supplierAddress,
    supplierTaxCode: record.supplierTaxCode,
    bankAccount: record.bankAccount,
    invoicePaymentMethod: record.invoicePaymentMethod,
    invoiceForm: record.invoiceForm,
    invoiceSeries: record.invoiceSeries,
    invoiceNo: record.invoiceNo,
    invoiceDate: record.invoiceDate ? dayjs(record.invoiceDate) : null,
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as typeof initial;
    const { id, ...input } = record;
    try {
      await save.mutateAsync({
        id,
        input: { ...input, ...values, invoiceDate: values.invoiceDate?.format(ISO_DATE) ?? null },
      });
      message.success('Đã lưu hóa đơn.');
      setEditing(false);
      onSaved();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được hóa đơn.');
    }
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const actions: ToolbarAction[] = [
    { key: 'prev', label: 'Trước', icon: <ArrowLeftOutlined />, disabled: true, onClick: notReady },
    { key: 'next', label: 'Sau', icon: <ArrowRightOutlined />, disabled: true, onClick: notReady },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: editing, onClick: () => setEditing(true) },
    { key: 'save', label: 'Cất', icon: <SaveOutlined />, disabled: !editing || save.isPending, onClick: () => void submit() },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, disabled: editing, onClick: notReady },
    {
      key: 'undo',
      label: 'Hoãn',
      icon: <UndoOutlined />,
      disabled: !editing,
      onClick: () => {
        form.resetFields();
        setEditing(false);
      },
    },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: editing, onClick: () => form.resetFields() },
    { key: 'utils', label: 'Tiện ích', icon: <ToolOutlined />, onClick: notReady },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: editing, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

  const total = (label: string, value: number) => (
    <div className="po-total-item">
      <span className="po-total-label">{label}</span>
      <span className="po-total-value">{fmtNumber(value)}</span>
    </div>
  );
  const buyer = employees.data?.find((e) => e.id === record.buyerId);

  return (
    <Modal open width="min(1100px, 95vw)" footer={null} closable={false} maskClosable={false} style={{ top: 24 }}>
      <Toolbar actions={actions} stacked />
      <Form
        form={form}
        name="return-invoice"
        size="small"
        disabled={!editing}
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '112px' }}
        wrapperCol={{ flex: 1 }}
        className="po-form return-invoice"
        initialValues={initial}
      >
        <div className="voucher-title">
          <h2>Hóa đơn trả lại hàng mua</h2>
        </div>
        <div className="po-header voucher-head">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item label="Nhà cung cấp">
              <div className="po-row">
                <Input className="po-supplier-code" value={record.supplierCode} disabled aria-label="Mã nhà cung cấp" />
                <Form.Item name="supplierName" noStyle>
                  <Input aria-label="Tên nhà cung cấp" />
                </Form.Item>
              </div>
            </Form.Item>
            <Form.Item name="supplierAddress" label="Địa chỉ">
              <Input />
            </Form.Item>
            <div className="po-row">
              <Form.Item name="supplierTaxCode" label="Mã số thuế">
                <Input />
              </Form.Item>
              <Form.Item name="bankAccount" label="TK ngân hàng">
                <Input />
              </Form.Item>
            </div>
            <Form.Item name="invoicePaymentMethod" label="Hình thức TT">
              <Input />
            </Form.Item>
            <div className="po-row">
              <Form.Item label="NV mua hàng">
                <Input value={buyer?.name ?? ''} disabled />
              </Form.Item>
              {/* Chưa có "Ghi sổ"; MISA tích sẵn và khóa ô này. */}
              <Checkbox disabled checked={false}>
                Đã hạch toán
              </Checkbox>
            </div>
            <Form.Item label="Tham chiếu">
              <button type="button" className="ref-link" onClick={onClose}>
                {returnNumberOf(record)}
              </button>
            </Form.Item>
          </fieldset>
          <fieldset className="po-box">
            <legend>Hóa đơn</legend>
            <Form.Item name="invoiceForm" label="Mẫu số HĐ">
              <Input />
            </Form.Item>
            <Form.Item name="invoiceSeries" label="Ký hiệu HĐ">
              <Input />
            </Form.Item>
            <Form.Item name="invoiceNo" label="Số hóa đơn">
              <Input />
            </Form.Item>
            <Form.Item name="invoiceDate" label="Ngày hóa đơn">
              <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
          </fieldset>
        </div>
      </Form>
      <Tabs
        size="small"
        items={[
          {
            key: 'goods',
            label: '1. Hàng tiền',
            children: (
              <div style={{ height: 220 }}>
                <DataGrid<ReturnLineRow>
                  rowData={record.lines}
                  columnDefs={invoiceColumns}
                  defaultColDef={COL_DEF}
                  getRowId={(p) => p.data.id}
                  pinnedBottomRowData={returnTotalRow(record.lines)}
                />
              </div>
            ),
          },
          {
            key: 'other',
            label: '2. Khác',
            children: (
              <div className="return-other" style={{ height: 220 }}>
                <Checkbox disabled checked={record.printList}>
                  In kèm bảng kê
                </Checkbox>
                <span>Số: {record.listNo}</span>
                <span>Tên mặt hàng chung: {record.commonItemName}</span>
              </div>
            ),
          },
        ]}
      />
      <div className="po-totals">
        {total('Tổng tiền hàng', totals.goodsAmount)}
        {total('Tiền thuế GTGT', totals.vatAmount)}
        {total('Tổng tiền thanh toán', totals.payableAmount)}
      </div>
    </Modal>
  );
}

export const ReturnInvoiceModal = withAccess(['purchaseReturns'], ReturnInvoiceModalView);
