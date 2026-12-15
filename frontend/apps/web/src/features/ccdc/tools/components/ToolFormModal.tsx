import { useEffect, useMemo, useState } from 'react';
import { CloseCircleOutlined, FileAddOutlined, SaveOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import {
  createEmptyToolAllocation,
  createEmptyToolDescription,
  createEmptyToolUsage,
  toolPeriodAmount,
  uid,
  type Tool,
  type ToolAllocation,
  type ToolDescription,
  type ToolInput,
  type ToolSource,
  type ToolSourceLine,
  type ToolUsage,
} from '@foodland/shared';
import { ToolTypeSelect } from '@/features/ccdc/tool-types';
import { AccountSelect, useAccounts } from '@/features/catalog/accounts';
import { useDepartments } from '@/features/catalog/departments';
import { usePeriod } from '@/features/system/period';
import { useExpenseItems } from '@/features/catalog/expense-items';
import { DataGrid, EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { AutoComplete, Button, Checkbox, DatePicker, Form, Input, InputNumber, Modal, Spin, Tabs, useAppApi, SaveButton } from '@/shared/ui';
import { toolsApi } from '../api/toolsApi';
import { allocationColumns, descriptionColumns, sourceColumns, usageColumns } from '../config/gridColumns';
import { useSaveTool, useTool, useTools } from '../hooks/useTools';
import { DecreasedAssetsModal, SourceLinesModal, SourceVouchersModal } from './SourcePickers';
import { withAccess } from '@/shared/ui';

type FormValues = Pick<
  ToolInput,
  | 'voucherNo' | 'code' | 'name' | 'typeId' | 'groupName' | 'reason' | 'unit' | 'quantity' | 'unitPrice' | 'amount' | 'periods' | 'periodAmount' | 'pendingAccount' | 'stopAllocation'
  | 'openingAllocated' | 'openingRemainingPeriods'
> & { recordDate: Dayjs };

const money = { formatter: (v?: number | string) => fmtNumber(Number(v ?? 0)), parser: (v?: string) => Number(String(v ?? '').replace(/\./g, '').replace(',', '.')) || 0 };

/**
 * "Ghi tăng CCDC" theo ảnh MISA 08/12/2026. `id` null = thêm mới. `opening`: khai báo CCDC đầu kỳ, dựng từ form ghi tăng
 * `[XÁC NHẬN]` 08/12/2026 (MISA đang khóa sổ nên không có ảnh form khai báo); mở bản ghi đầu kỳ thì tự vào chế độ này.
 */
function ToolFormModalView({ id, opening = false, onClose }: { id: string | null; opening?: boolean; onClose: () => void }) {
  const record = useTool(id);
  const waiting = id !== null && (record.isFetching || !record.data);
  // "Cất & Thêm" (khai báo đầu kỳ, nhập liên tiếp) dựng lại form trống bằng cách đổi key.
  const [round, setRound] = useState(0);
  const current = id && round === 0 ? record.data : undefined;
  const isOpening = current?.isOpening ?? opening;
  return (
    <Modal open title={isOpening ? 'Khai báo CCDC đầu kỳ' : 'Ghi tăng CCDC'} width="min(1040px, 97vw)" footer={null} maskClosable={false} onCancel={onClose} style={{ top: 16 }}>
      {waiting ? <Spin /> : <ToolForm key={`${id ?? 'new'}-${round}`} record={current} opening={isOpening} onClose={onClose} onSaveAndNew={() => setRound((n) => n + 1)} />}
    </Modal>
  );
}

export const ToolFormModal = withAccess(['tools'], ToolFormModalView);

function ToolForm({ record, opening, onClose, onSaveAndNew }: { record?: Tool; opening: boolean; onClose: () => void; onSaveAndNew: () => void }) {
  const { message } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const departments = useDepartments();
  const accounts = useAccounts();
  const expenseItems = useExpenseItems();
  const expenseCodes = useMemo(() => (expenseItems.data ?? []).filter((x) => x.isActive).map((x) => x.code), [expenseItems.data]);
  const tools = useTools();
  const save = useSaveTool();
  const period = usePeriod();

  const [usages, setUsages] = useState<ToolUsage[]>(record?.usages ?? []);
  const [allocations, setAllocations] = useState<ToolAllocation[]>(record?.allocations ?? []);
  const [descriptions, setDescriptions] = useState<ToolDescription[]>(record?.descriptions ?? []);
  const [sources, setSources] = useState<ToolSource[]>(record?.sources ?? []);
  const [picker, setPicker] = useState<'lines' | 'assets' | 'vouchers' | null>(null);

  useEffect(() => {
    // Đầu kỳ ghi số chứng từ "OPN" như sổ của MISA, không lấy số GTCC.
    if (record || opening) return;
    void toolsApi.nextNo().then((voucherNo) => form.setFieldsValue({ voucherNo }));
  }, [record, opening, form]);
  // Khai báo đầu kỳ: ngày ghi tăng mặc định là ngày số dư đầu kỳ (có thể đến sau lúc mở form).
  useEffect(() => {
    if (!record && opening && period.data) form.setFieldsValue({ recordDate: dayjs(period.data.openingDate) });
  }, [record, opening, period.data, form]);
  const amount = Form.useWatch('amount', form) ?? record?.amount ?? 0;
  const openingAllocated = Form.useWatch('openingAllocated', form) ?? record?.openingAllocated ?? 0;

  const departmentCodes = useMemo(() => (departments.data ?? []).filter((d) => d.isActive).map((d) => d.code), [departments.data]);
  const departmentName = (code: string) => departments.data?.find((d) => d.code === code)?.name ?? '';
  // TK chi phí: tài khoản đầu 6, cùng 154, 241, 242, 811.
  const expenseAccounts = useMemo(() => (accounts.data ?? []).map((a) => a.code).filter((c) => /^(6|154|241|242|811)/.test(c)), [accounts.data]);
  const groupOptions = useMemo(() => [...new Set((tools.data ?? []).map((t) => t.groupName).filter(Boolean))].map((value) => ({ value })), [tools.data]);

  const usageCols = useMemo(() => usageColumns(true, departmentCodes), [departmentCodes]);
  const allocationCols = useMemo(() => allocationColumns(true, departmentCodes, expenseAccounts, expenseCodes), [departmentCodes, expenseAccounts, expenseCodes]);
  const descriptionCols = useMemo(() => descriptionColumns(true), []);

  /** Đơn giá, thành tiền, số kỳ và số tiền phân bổ tính qua lại; "Số tiền PB hàng kỳ" vẫn sửa tay được `[GIẢ ĐỊNH]`. */
  const handleValuesChange = (changed: Partial<FormValues>) => {
    const v = form.getFieldsValue(true) as FormValues;
    let amount = Number(v.amount) || 0;
    if ('quantity' in changed || 'unitPrice' in changed) {
      amount = (Number(v.quantity) || 0) * (Number(v.unitPrice) || 0);
      form.setFieldsValue({ amount, periodAmount: toolPeriodAmount(amount, Number(v.periods) || 0) });
    } else if ('amount' in changed) {
      form.setFieldsValue({ unitPrice: v.quantity > 0 ? Math.round(amount / v.quantity) : 0, periodAmount: toolPeriodAmount(amount, Number(v.periods) || 0) });
    } else if ('periods' in changed) {
      form.setFieldsValue({ periodAmount: toolPeriodAmount(amount, Number(v.periods) || 0) });
    }
  };

  const withDepartment =
    <T extends { id: string }>(set: (rows: T[]) => void, codeField: keyof T, nameField: keyof T) =>
    (next: T[], edited?: { id: string; field: string }) =>
      set(edited?.field === codeField ? next.map((r) => (r.id === edited.id ? { ...r, [nameField]: departmentName(String(r[codeField])) } : r)) : next);

  /** Lấy từ chứng từ mua, xuất kho: điền tên, đơn vị tính, số lượng, giá trị và ghi vào "Nguồn gốc hình thành". */
  const pickLines = (lines: ToolSourceLine[]) => {
    const first = lines[0]!;
    const quantity = lines.reduce((sum, l) => sum + l.quantity, 0);
    const amount = lines.reduce((sum, l) => sum + l.amount, 0);
    const periods = Number(form.getFieldValue('periods')) || 1;
    form.setFieldsValue({
      name: form.getFieldValue('name') || first.itemName,
      unit: first.unit,
      quantity,
      amount,
      unitPrice: quantity > 0 ? Math.round(amount / quantity) : 0,
      periodAmount: toolPeriodAmount(amount, periods),
    });
    setSources(lines.map((l) => ({ id: uid(), voucherDate: l.voucherDate, voucherNo: l.voucherNo, description: l.itemName, debitAccount: l.debitAccount, creditAccount: l.creditAccount, amount: l.amount })));
  };

  const submit = async (andNew = false) => {
    try {
      await form.validateFields();
    } catch {
      return;
    }
    const values = form.getFieldsValue(true) as FormValues;
    const input: ToolInput = {
      ...values,
      voucherNo: values.voucherNo.trim(),
      code: values.code.trim(),
      name: values.name.trim(),
      typeId: values.typeId ?? null,
      recordDate: values.recordDate.format(ISO_DATE),
      quantity: Number(values.quantity) || 0,
      unitPrice: Number(values.unitPrice) || 0,
      amount: Number(values.amount) || 0,
      periods: Number(values.periods) || 0,
      periodAmount: Number(values.periodAmount) || 0,
      usages: usages.filter((u) => u.departmentCode),
      allocations: allocations.filter((a) => a.objectCode),
      descriptions: descriptions.filter((d) => d.description.trim() || d.serialNo.trim()),
      sources,
      isOpening: opening,
      openingAllocated: opening ? Number(values.openingAllocated) || 0 : 0,
      openingRemainingPeriods: opening ? Number(values.openingRemainingPeriods) || 0 : 0,
    };
    try {
      await save.mutateAsync({ id: record?.id, input });
      message.success(record || opening ? 'Đã lưu công cụ dụng cụ.' : 'Đã ghi tăng công cụ dụng cụ.');
      if (andNew) onSaveAndNew();
      else onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const required = (text: string) => [{ required: true, whitespace: true, message: text }];

  return (
    <>
      <h2 className="tool-title">Công cụ dụng cụ</h2>
      {/* Đầu kỳ chuyển từ phần mềm cũ nên không lấy từ chứng từ. */}
      {!opening && (
        <div className="tool-sources">
          <span>Lấy CCDC từ chứng từ xuất kho/ mua hàng</span>
          <Button size="small" aria-label="Chọn từ chứng từ xuất kho, mua hàng" onClick={() => setPicker('lines')}>
            ...
          </Button>
          <span>Lấy CCDC từ chứng từ ghi giảm TSCĐ</span>
          <Button size="small" aria-label="Chọn từ chứng từ ghi giảm tài sản cố định" onClick={() => setPicker('assets')}>
            ...
          </Button>
        </div>
      )}
      <Form<FormValues>
        form={form}
        size="small"
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '128px' }}
        wrapperCol={{ flex: 1 }}
        className="po-form"
        onValuesChange={handleValuesChange}
        initialValues={{
          voucherNo: record?.voucherNo ?? (opening ? 'OPN' : ''),
          recordDate: record ? dayjs(record.recordDate) : opening ? dayjs().subtract(1, 'year').endOf('year') : dayjs(),
          code: record?.code ?? '',
          name: record?.name ?? '',
          typeId: record?.typeId ?? null,
          groupName: record?.groupName ?? '',
          reason: record?.reason ?? '',
          unit: record?.unit ?? '',
          quantity: record?.quantity ?? 1,
          unitPrice: record?.unitPrice ?? 0,
          amount: record?.amount ?? 0,
          periods: record?.periods ?? 1,
          periodAmount: record?.periodAmount ?? 0,
          pendingAccount: record?.pendingAccount ?? '242',
          stopAllocation: record?.stopAllocation ?? false,
          openingAllocated: record?.openingAllocated ?? 0,
          openingRemainingPeriods: record?.openingRemainingPeriods ?? 0,
        }}
      >
        <fieldset className="po-box tool-box">
          <legend>Thông tin chung</legend>
          <div className="tool-fields">
            <div>
              <Form.Item name="voucherNo" label="Số CT ghi tăng (*)" rules={required('Nhập số chứng từ')}>
                <Input style={{ width: 180 }} />
              </Form.Item>
              <Form.Item name="recordDate" label="Ngày ghi tăng (*)" rules={[{ required: true, message: 'Chọn ngày' }]}>
                <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: 180 }} />
              </Form.Item>
              <Form.Item name="code" label="Mã CCDC (*)" rules={required('Nhập mã CCDC')}>
                <Input />
              </Form.Item>
              <Form.Item name="name" label="Tên CCDC (*)" rules={required('Nhập tên CCDC')}>
                <Input />
              </Form.Item>
              <Form.Item name="typeId" label="Loại CCDC">
                <ToolTypeSelect />
              </Form.Item>
              <Form.Item name="groupName" label="Nhóm CCDC">
                <AutoComplete options={groupOptions} />
              </Form.Item>
              <Form.Item name="reason" label="Lý do ghi tăng">
                <Input />
              </Form.Item>
              <div className="po-row">
                <Form.Item name="unit" label="Đơn vị tính">
                  <Input />
                </Form.Item>
                <Form.Item name="quantity" label="Số lượng" labelCol={{ flex: '80px' }}>
                  <InputNumber min={0} style={{ width: '100%' }} />
                </Form.Item>
              </div>
            </div>
            <div>
              <Form.Item name="unitPrice" label="Đơn giá">
                <InputNumber min={0} style={{ width: '100%' }} {...money} />
              </Form.Item>
              <Form.Item name="amount" label="Thành tiền">
                <InputNumber min={0} style={{ width: '100%' }} {...money} />
              </Form.Item>
              <Form.Item name="periods" label="Số kỳ phân bổ (*)" rules={[{ required: true, message: 'Nhập số kỳ' }]}>
                <InputNumber min={1} precision={0} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item name="periodAmount" label="Số tiền PB hàng kỳ">
                <InputNumber min={0} style={{ width: '100%' }} {...money} />
              </Form.Item>
              {opening && (
                <>
                  <Form.Item name="openingAllocated" label="Giá trị đã phân bổ">
                    <InputNumber min={0} style={{ width: '100%' }} {...money} />
                  </Form.Item>
                  <Form.Item label="Giá trị còn lại">
                    <Input disabled aria-label="Giá trị còn lại" value={fmtNumber((Number(amount) || 0) - (Number(openingAllocated) || 0))} />
                  </Form.Item>
                  <Form.Item name="openingRemainingPeriods" label="Số kỳ còn lại">
                    <InputNumber min={0} precision={0} style={{ width: '100%' }} />
                  </Form.Item>
                </>
              )}
              <div className="po-row">
                <Form.Item name="pendingAccount" label="TK chờ phân bổ">
                  <AccountSelect />
                </Form.Item>
                <Form.Item name="stopAllocation" valuePropName="checked">
                  <Checkbox>Ngừng phân bổ</Checkbox>
                </Form.Item>
              </div>
            </div>
          </div>
        </fieldset>
      </Form>

      <Tabs
        size="small"
        items={[
          {
            key: 'usage',
            label: '1. Đơn vị sử dụng',
            children: <EditableListGrid<ToolUsage> rows={usages} columns={usageCols} createRow={createEmptyToolUsage} onChange={withDepartment(setUsages, 'departmentCode', 'departmentName')} height={220} />,
          },
          {
            key: 'allocation',
            label: '2. Thiết lập phân bổ',
            children: <EditableListGrid<ToolAllocation> rows={allocations} columns={allocationCols} createRow={createEmptyToolAllocation} onChange={withDepartment(setAllocations, 'objectCode', 'objectName')} height={220} />,
          },
          {
            key: 'description',
            label: '3. Mô tả chi tiết',
            children: <EditableListGrid<ToolDescription> rows={descriptions} columns={descriptionCols} createRow={createEmptyToolDescription} onChange={setDescriptions} height={220} />,
          },
          ...(opening
            ? []
            : [{
            key: 'source',
            label: '4. Nguồn gốc hình thành',
            children: (
              <>
                <div className="tool-sources">
                  <span>Chọn chứng từ nguồn gốc hình thành</span>
                  <Button size="small" onClick={() => setPicker('vouchers')}>
                    Chọn ...
                  </Button>
                </div>
                <div style={{ height: 190 }}>
                  <DataGrid<ToolSource> rowData={sources} columnDefs={sourceColumns} getRowId={(p) => p.data.id} />
                </div>
              </>
            ),
          }]),
        ]}
      />
      <div className="form-footer">
        <Button type="primary" icon={<SaveOutlined />} loading={save.isPending} onClick={() => void submit()}>
          {record || opening ? 'Cất' : 'Ghi tăng'}
        </Button>
        {opening && !record && (
          <SaveButton icon={<FileAddOutlined />} loading={save.isPending} onClick={() => void submit(true)}>
            Cất & Thêm
          </SaveButton>
        )}
        <Button icon={<CloseCircleOutlined />} onClick={onClose}>
          Hủy bỏ
        </Button>
      </div>

      {picker === 'lines' && <SourceLinesModal onPick={pickLines} onClose={() => setPicker(null)} />}
      {picker === 'assets' && <DecreasedAssetsModal onClose={() => setPicker(null)} />}
      {picker === 'vouchers' && (
        <SourceVouchersModal
          onPick={(rows) => setSources(rows.map(({ typeName: _type, postingDate: _posting, ...row }) => row))}
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}
