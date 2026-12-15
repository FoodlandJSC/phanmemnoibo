import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  AuditOutlined,
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  ExportOutlined,
  FileTextOutlined,
  PaperClipOutlined,
  PlusOutlined,
  PrinterOutlined,
  QuestionCircleOutlined,
  ReloadOutlined,
  SaveOutlined,
  SearchOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import type { CellValueChangedEvent } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  costItemTotal,
  costJournal,
  distributionAmounts,
  splitReferences,
  type CostAllocationItem,
  type CostAllocationVoucher,
  type CostAllocationVoucherInput,
  type CostDistribution,
} from '@foodland/shared';
import { useAccounts } from '@/features/catalog/accounts';
import { useDepartments } from '@/features/catalog/departments';
import { useExpenseItems } from '@/features/catalog/expense-items';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { DataGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { downloadExcel, excelNumber } from '@/shared/lib/excel';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Form, Input, Modal, Spin, Tabs, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { costAllocationsApi } from '../api/costAllocationsApi';
import { costDistributionColumns, costItemColumns, costJournalColumns, type CostDistributionRow, type CostItemRow, type CostJournalRow } from '../config/costColumns';
import { useCostAllocation, useCostProposal, useDeleteCostAllocation, useSaveCostAllocation } from '../hooks/useCostAllocations';
import { useTools } from '../hooks/useTools';
import { PickAllocationToolsModal } from './PickAllocationToolsModal';
import { withAccess } from '@/shared/ui';

export type CostFormMode = 'view' | 'edit' | 'create';

interface Props {
  mode: CostFormMode;
  id: string | null;
  /** Kỳ chọn ở hộp "Chọn kỳ tính chi phí CCDC" khi thêm mới. */
  period: { month: number; year: number };
  ids?: string[];
  onNavigate: (id: string) => void;
  onModeChange: (mode: CostFormMode) => void;
  onAdd: () => void;
  onClose: () => void;
}

type FormValues = { description: string; postingDate: Dayjs; voucherDate: Dayjs; voucherNo: string };
type Source = { items: CostAllocationItem[]; distributions: CostDistribution[] };

function CostAllocationFormModalView(props: Props) {
  // Đổi key để dựng lại form khi chuyển chứng từ, hoãn hoặc nạp lại.
  const [round, setRound] = useState(0);
  const creating = props.mode === 'create';
  const record = useCostAllocation(creating ? null : props.id);
  const proposal = useCostProposal(props.period.month, props.period.year, creating);
  const waiting = creating ? proposal.isFetching || !proposal.data : record.isFetching || !record.data;
  return (
    <Modal open width="min(1240px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <CostAllocationForm
          key={`${creating ? 'new' : props.id}-${round}`}
          {...props}
          record={creating ? undefined : record.data}
          source={creating ? proposal.data! : record.data!}
          onReset={() => setRound((n) => n + 1)}
        />
      )}
    </Modal>
  );
}

export const CostAllocationFormModal = withAccess(['tools'], CostAllocationFormModalView);

function CostAllocationForm({
  mode,
  record,
  source,
  period,
  ids = [],
  onNavigate,
  onModeChange,
  onAdd,
  onClose,
  onReset,
}: Props & { record?: CostAllocationVoucher; source: Source; onReset: () => void }) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveCostAllocation();
  const remove = useDeleteCostAllocation();
  const tools = useTools();
  const departments = useDepartments();
  const accounts = useAccounts();
  const expenseItems = useExpenseItems();
  const expenseCodes = useMemo(() => (expenseItems.data ?? []).filter((x) => x.isActive).map((x) => x.code), [expenseItems.data]);
  const readOnly = mode === 'view';
  const month = record?.month ?? period.month;
  const year = record?.year ?? period.year;

  const [items, setItems] = useState<CostAllocationItem[]>(source.items);
  const [distributions, setDistributions] = useState<CostDistribution[]>(source.distributions);
  const [reference, setReference] = useState(record?.referenceNote ?? '');
  const [pickingReference, setPickingReference] = useState(false);
  const [pickingTools, setPickingTools] = useState(false);
  const references = splitReferences(reference);
  const defaultDescription = `Phân bổ chi phí CCDC tháng ${month} năm ${year}`;
  const description = Form.useWatch('description', form) ?? record?.description ?? defaultDescription;

  useEffect(() => {
    if (record) return;
    void costAllocationsApi.nextNo().then((voucherNo) => form.setFieldsValue({ voucherNo }));
  }, [record, form]);

  const departmentList = useMemo(() => (departments.data ?? []).filter((d) => d.isActive), [departments.data]);
  const expenseAccounts = useMemo(() => (accounts.data ?? []).map((a) => a.code).filter((c) => /^(6|154|241|242|811)/.test(c)), [accounts.data]);

  const amounts = distributionAmounts({ items, distributions });
  const itemRows: CostItemRow[] = items.map((i) => ({ ...i, id: i.toolId, total: costItemTotal(i) }));
  const distributionRows: CostDistributionRow[] = distributions
    .map((d) => {
      const item = items.find((i) => i.toolId === d.toolId);
      return { ...d, code: item?.code ?? '', name: item?.name ?? '', cost: item ? costItemTotal(item) : 0, amount: amounts.get(d.id) ?? 0 };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
  const journal: CostJournalRow[] = costJournal({ items, distributions, description });
  const totalCost = itemRows.reduce((s, r) => s + r.total, 0);

  const itemColumns = useMemo(() => costItemColumns(!readOnly), [readOnly]);
  const distributionColumns = useMemo(
    () => costDistributionColumns(!readOnly, departmentList.map((d) => d.code), expenseAccounts, expenseCodes),
    [readOnly, departmentList, expenseAccounts, expenseCodes],
  );

  // AG Grid ghi thẳng vào đối tượng dòng đang hiển thị nên chép lại vào state.
  const itemChanged = (event: CellValueChangedEvent<CostItemRow>) =>
    setItems((current) => current.map((i) => (i.toolId === event.data.toolId ? { ...i, amountInUse: Number(event.data.amountInUse) || 0 } : i)));
  const distributionChanged = (event: CellValueChangedEvent<CostDistributionRow>) => {
    const row = event.data;
    setDistributions((current) =>
      current.map((d) =>
        d.id === row.id
          ? {
              ...d,
              objectCode: row.objectCode,
              objectName: departmentList.find((x) => x.code === row.objectCode)?.name ?? '',
              rate: Number(row.rate) || 0,
              expenseAccount: row.expenseAccount,
              expenseItem: row.expenseItem,
            }
          : d,
      ),
    );
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const input: CostAllocationVoucherInput = {
      voucherNo: values.voucherNo ?? '',
      month,
      year,
      description: values.description ?? '',
      postingDate: values.postingDate.format(ISO_DATE),
      voucherDate: values.voucherDate.format(ISO_DATE),
      referenceNote: reference,
      items,
      distributions,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu chứng từ phân bổ.');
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
      title: 'Xóa chứng từ phân bổ',
      content: `Xóa ${record.voucherNo}? Giá trị đã phân bổ của các CCDC sẽ trở lại.`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(record.id);
          message.success('Đã xóa.');
          onClose();
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const exportTable = () => {
    const number = (value: unknown) => (typeof value === 'number' ? excelNumber(value) : String(value ?? ''));
    void downloadExcel({
      fileName: `bang-phan-bo-${month}-${year}`,
      title: `Bảng phân bổ công cụ dụng cụ tháng ${month}/${year}`,
      columns: [
        { header: 'Mã CCDC', width: 120 },
        { header: 'Tên CCDC', width: 220 },
        { header: 'Chi phí phân bổ', width: 140, align: 'right' },
        { header: 'Đối tượng phân bổ', width: 150 },
        { header: 'Tên đối tượng', width: 220 },
        { header: 'Tỷ lệ (%)', width: 90, align: 'right' },
        { header: 'Số tiền', width: 130, align: 'right' },
        { header: 'TK chi phí', width: 100 },
        { header: 'Khoản mục CP', width: 140 },
      ],
      rows: distributionRows.map((r) => ({
        cells: [r.code, r.name, number(r.cost), r.objectCode, r.objectName, number(r.rate), number(r.amount), r.expenseAccount, r.expenseItem].map((v) => v ?? ''),
      })),
    });
  };

  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');
  const index = record ? ids.indexOf(record.id) : -1;
  const actions: ToolbarAction[] = [
    { key: 'prev', label: 'Trước', icon: <ArrowLeftOutlined />, disabled: !readOnly || index <= 0, onClick: () => onNavigate(ids[index - 1]!) },
    { key: 'next', label: 'Sau', icon: <ArrowRightOutlined />, disabled: !readOnly || index < 0 || index >= ids.length - 1, onClick: () => onNavigate(ids[index + 1]!) },
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, disabled: !readOnly, onClick: onAdd },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: !readOnly || !record, onClick: () => onModeChange('edit') },
    { key: 'save', label: 'Cất', icon: <SaveOutlined />, disabled: readOnly || save.isPending, onClick: () => void submit() },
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
    { key: 'post', label: 'Ghi sổ', icon: <AuditOutlined />, disabled: !readOnly, onClick: notReady },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, disabled: !readOnly, onClick: onReset },
    { key: 'template', label: 'Mẫu', icon: <FileTextOutlined />, onClick: notReady },
    { key: 'print', label: 'In', icon: <PrinterOutlined />, onClick: notReady },
    { key: 'export', label: 'Xuất excel', icon: <ExportOutlined />, onClick: exportTable },
    { key: 'attach', label: 'Đính kèm', icon: <PaperClipOutlined />, onClick: notReady },
    { key: 'help', label: 'Giúp', icon: <QuestionCircleOutlined />, onClick: notReady },
    { key: 'close', label: 'Đóng', icon: <CloseCircleOutlined />, onClick: onClose },
  ];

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
        initialValues={{
          description: record?.description ?? defaultDescription,
          // Mặc định ngày cuối của tháng tính chi phí.
          postingDate: record ? dayjs(record.postingDate) : dayjs(new Date(year, month - 1, 1)).endOf('month'),
          voucherDate: record ? dayjs(record.voucherDate) : dayjs(new Date(year, month - 1, 1)).endOf('month'),
          voucherNo: record?.voucherNo ?? '',
        }}
      >
        <div className="voucher-title">
          <h2>Phân bổ chi phí CCDC</h2>
        </div>
        <div className="po-header">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item name="description" label="Diễn giải">
              <Input />
            </Form.Item>
            <div className="cost-period">
              <span>Tháng</span>
              <Input disabled aria-label="Tháng" value={month} />
              <span>Năm</span>
              <Input disabled aria-label="Năm" value={year} />
            </div>
            <Form.Item label="Tham chiếu">
              <span className="po-refs">{references.join(', ')}</span>
              <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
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
            <Form.Item name="voucherNo" label="Số chứng từ">
              <Input />
            </Form.Item>
          </fieldset>
        </div>
      </Form>

      <Tabs
        size="small"
        items={[
          {
            key: 'items',
            label: '1. Xác định mức chi phí',
            children: (
              <div className="cost-grid">
                <DataGrid<CostItemRow>
                  rowData={itemRows}
                  columnDefs={itemColumns}
                  getRowId={(p) => p.data.id}
                  onCellValueChanged={itemChanged}
                  singleClickEdit
                  stopEditingWhenCellsLoseFocus
                  pinnedBottomRowData={[
                    { id: '__total__', totalLabel: `Số dòng = ${itemRows.length}`, total: totalCost, amountInUse: itemRows.reduce((s, r) => s + r.amountInUse, 0), decreasedValue: 0 } as CostItemRow,
                  ]}
                />
              </div>
            ),
          },
          {
            key: 'distribution',
            label: '2. Phân bổ',
            children: (
              <>
                <div className="cost-grid cost-grid-short">
                  <DataGrid<CostDistributionRow>
                    rowData={distributionRows}
                    columnDefs={distributionColumns}
                    getRowId={(p) => p.data.id}
                    onCellValueChanged={distributionChanged}
                    singleClickEdit
                    stopEditingWhenCellsLoseFocus
                    pinnedBottomRowData={[
                      { id: '__total__', totalLabel: `Số dòng = ${distributionRows.length}`, amount: distributionRows.reduce((s, r) => s + r.amount, 0) } as CostDistributionRow,
                    ]}
                  />
                </div>
                <div className="cost-actions">
                  <Button size="small" disabled={readOnly} onClick={() => setPickingTools(true)}>
                    Chọn nhiều CCDC để phân bổ cùng lúc...
                  </Button>
                  <Button size="small" disabled={readOnly || distributions.length === 0} onClick={() => setDistributions([])}>
                    Loại bỏ tất cả CCDC
                  </Button>
                </div>
              </>
            ),
          },
          {
            key: 'journal',
            label: '3. Hạch toán',
            children: (
              <div className="cost-grid">
                <DataGrid<CostJournalRow>
                  rowData={journal}
                  columnDefs={costJournalColumns}
                  getRowId={(p) => p.data.id}
                  pinnedBottomRowData={[{ id: '__total__', totalLabel: `Số dòng = ${journal.length}`, amount: journal.reduce((s, r) => s + r.amount, 0) } as CostJournalRow]}
                />
              </div>
            ),
          },
        ]}
      />

      {pickingReference && (
        <ReferencePickerModal picked={references} onPick={(added) => setReference([...references, ...added].join(', '))} onClose={() => setPickingReference(false)} />
      )}
      {pickingTools && (
        <PickAllocationToolsModal
          items={items.filter((i) => costItemTotal(i) > 0)}
          distributions={distributions}
          tools={tools.data ?? []}
          departments={departmentList}
          accounts={expenseAccounts}
          expenseItems={expenseCodes}
          onApply={setDistributions}
          onClose={() => setPickingTools(false)}
        />
      )}
    </>
  );
}
