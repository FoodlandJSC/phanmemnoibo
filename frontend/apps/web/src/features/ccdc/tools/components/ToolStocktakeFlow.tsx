import { useEffect, useMemo, useState } from 'react';
import { SearchOutlined, ToolOutlined } from '@ant-design/icons';
import type { CellValueChangedEvent } from 'ag-grid-community';
import type { Dayjs } from 'dayjs';
import {
  createEmptyStocktakeMember,
  splitReferences,
  type ToolStocktake,
  type ToolStocktakeInput,
  type ToolStocktakeLine,
  type ToolStocktakeMember,
} from '@foodland/shared';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { DataGrid, EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, Checkbox, DatePicker, Form, Input, Modal, Spin, Tabs, Toolbar, useAppApi, withAccess } from '@/shared/ui';
import { toolStocktakesApi } from '../api/toolStocktakesApi';
import { memberColumns, stocktakeColumns, type StocktakeRow } from '../config/stocktakeColumns';
import { useDeleteToolStocktake, useSaveToolStocktake, useStocktakeProposal, useToolStocktake } from '../hooks/useToolStocktakes';
import { ToolDecreaseFormModal, type DecreasePrefill } from './ToolDecreaseFormModal';
import { voucherActions } from './voucherActions';

type Mode = 'view' | 'edit' | 'create';
type Initial = { mode: 'new' } | { mode: 'view' | 'edit'; id: string };
type State = { mode: Mode; id: string | null; round: number; countDate: string };
type FormValues = { purpose: string; voucherDate: Dayjs; voucherNo: string; conclusion: string; handled: boolean };

const GRID_DEFAULT_COL_DEF = {};

/** Hộp "Kiểm kê CCDC": chọn ngày kiểm kê rồi sang phiếu. */
function DateModal({ onOk, onCancel }: { onOk: (date: string) => void; onCancel: () => void }) {
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  return (
    <Modal
      open
      title="Kiểm kê CCDC"
      width={380}
      maskClosable={false}
      onCancel={onCancel}
      footer={[
        <Button key="ok" type="primary" onClick={() => onOk(date.format(ISO_DATE))}>
          Đồng ý
        </Button>,
        <Button key="cancel" onClick={onCancel}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <div className="cost-period">
        <span>Kiểm kê đến ngày</span>
        <DatePicker aria-label="Kiểm kê đến ngày" format="DD/MM/YYYY" allowClear={false} value={date} onChange={(d) => d && setDate(d)} style={{ width: 150 }} />
      </div>
    </Modal>
  );
}

/** Luồng Kiểm kê CCDC: thêm mới hỏi ngày kiểm kê trước, xem và sửa vào thẳng phiếu. */
function ToolStocktakeFlowView({ initial, ids = [], onClose }: { initial: Initial; ids?: string[]; onClose: () => void }) {
  const [asking, setAsking] = useState(initial.mode === 'new');
  const [state, setState] = useState<State>(() => (initial.mode === 'new' ? { mode: 'create', id: null, round: 0, countDate: '' } : { mode: initial.mode, id: initial.id, round: 0, countDate: '' }));
  if (asking) {
    return (
      <DateModal
        onOk={(countDate) => {
          setState((s) => ({ ...s, mode: 'create', id: null, countDate }));
          setAsking(false);
        }}
        onCancel={onClose}
      />
    );
  }
  return <StocktakeModal state={state} ids={ids} setState={setState} onAskDate={() => setAsking(true)} onClose={onClose} />;
}

export const ToolStocktakeFlow = withAccess(['tools'], ToolStocktakeFlowView);

function StocktakeModal({ state, ids, setState, onAskDate, onClose }: { state: State; ids: string[]; setState: (next: State | ((s: State) => State)) => void; onAskDate: () => void; onClose: () => void }) {
  const creating = state.mode === 'create';
  const record = useToolStocktake(creating ? null : state.id);
  const proposal = useStocktakeProposal(state.countDate, creating);
  const waiting = creating ? proposal.isFetching || !proposal.data : record.isFetching || !record.data;
  return (
    <Modal open width="min(1320px, 98vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <StocktakeForm
          key={`${creating ? 'new' : state.id}-${state.round}`}
          state={state}
          record={creating ? undefined : record.data}
          proposed={creating ? proposal.data! : record.data!.lines}
          ids={ids}
          setState={setState}
          onAskDate={onAskDate}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function StocktakeForm({
  state,
  record,
  proposed,
  ids,
  setState,
  onAskDate,
  onClose,
}: {
  state: State;
  record?: ToolStocktake;
  proposed: ToolStocktakeLine[];
  ids: string[];
  setState: (next: State | ((s: State) => State)) => void;
  onAskDate: () => void;
  onClose: () => void;
}) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveToolStocktake();
  const remove = useDeleteToolStocktake();
  const readOnly = state.mode === 'view';
  const countDate = record?.countDate ?? state.countDate;
  const [voucherTime] = useState(() => record?.voucherTime ?? dayjs().format('HH:mm:ss'));

  const [lines, setLines] = useState<ToolStocktakeLine[]>(proposed);
  const [members, setMembers] = useState<ToolStocktakeMember[]>(record?.members ?? []);
  const [reference, setReference] = useState(record?.referenceNote ?? '');
  const [pickingReference, setPickingReference] = useState(false);
  const [decreasing, setDecreasing] = useState<DecreasePrefill | null>(null);
  const references = splitReferences(reference);

  useEffect(() => {
    if (record) return;
    void toolStocktakesApi.nextNo().then((voucherNo) => form.setFieldsValue({ voucherNo }));
  }, [record, form]);

  const columns = useMemo(() => stocktakeColumns(!readOnly), [readOnly]);
  const rows: StocktakeRow[] = lines;
  const sum = (pick: (l: ToolStocktakeLine) => number) => lines.reduce((s, l) => s + pick(l), 0);
  const totalRow: StocktakeRow[] = [
    {
      id: '__total__',
      totalLabel: `Số dòng = ${lines.length}`,
      bookQuantity: sum((l) => l.bookQuantity),
      counted: sum((l) => l.counted),
      bad: sum((l) => l.bad),
      handledQuantity: sum((l) => l.handledQuantity),
    } as StocktakeRow,
  ];

  // AG Grid ghi thẳng vào đối tượng dòng đang hiển thị nên chép lại vào state.
  const changed = (event: CellValueChangedEvent<StocktakeRow>) => {
    const row = event.data;
    setLines((current) =>
      current.map((l) =>
        l.id === row.id
          ? { ...l, counted: Number(row.counted) || 0, bad: Number(row.bad) || 0, action: row.action, handledQuantity: Number(row.handledQuantity) || 0, note: row.note ?? '' }
          : l,
      ),
    );
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const input: ToolStocktakeInput = {
      voucherNo: values.voucherNo ?? '',
      voucherDate: values.voucherDate.format(ISO_DATE),
      voucherTime,
      countDate,
      purpose: values.purpose ?? '',
      referenceNote: reference,
      members: members.filter((m) => m.name.trim()),
      conclusion: values.conclusion ?? '',
      handled: !!values.handled,
      lines,
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu phiếu kiểm kê.');
      setState((s) => ({ ...s, mode: 'view', id: saved.id, round: s.round + 1 }));
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa phiếu kiểm kê',
      content: `Xóa ${record.voucherNo}?`,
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

  const toDecrease = record?.lines.filter((l) => l.action === 'decrease' && l.handledQuantity > 0) ?? [];
  const actions = voucherActions({
    readOnly,
    hasRecord: !!record,
    saving: save.isPending,
    index: record ? ids.indexOf(record.id) : -1,
    ids,
    onNavigate: (id) => setState((s) => ({ ...s, mode: 'view', id, round: s.round + 1 })),
    onAdd: onAskDate,
    onEdit: () => setState((s) => ({ ...s, mode: 'edit' })),
    onSave: () => void submit(),
    onDelete: handleDelete,
    onUndo: () => (record ? setState((s) => ({ ...s, mode: 'view', id: record.id, round: s.round + 1 })) : onClose()),
    onReload: () => setState((s) => ({ ...s, round: s.round + 1 })),
    onClose,
    notReady: () => message.info('Chức năng này chưa làm ở bước đầu.'),
    // "Ghi tăng" cho CCDC thừa khi kiểm kê chưa làm: ghi tăng thủ công ở menu Ghi tăng.
    extra: [
      {
        key: 'decrease',
        label: 'Ghi giảm',
        icon: <ToolOutlined />,
        disabled: !readOnly || toDecrease.length === 0,
        title: toDecrease.length === 0 ? 'Chọn kiến nghị "Ghi giảm" và số lượng xử lý ở các dòng cần ghi giảm, rồi cất' : 'Lập chứng từ ghi giảm từ các dòng kiến nghị ghi giảm',
        onClick: () =>
          record &&
          setDecreasing({
            reason: 'stocktake',
            referenceNote: record.voucherNo,
            stocktakeId: record.id,
            lines: toDecrease.map((l) => ({ toolId: l.toolId, departmentCode: l.departmentCode, quantity: l.handledQuantity })),
          }),
      },
    ],
  });

  return (
    <>
      <Toolbar actions={actions} stacked />
      <Form<FormValues>
        form={form}
        size="small"
        disabled={readOnly}
        labelAlign="left"
        colon={false}
        labelCol={{ flex: '120px' }}
        wrapperCol={{ flex: 1 }}
        className="po-form"
        initialValues={{
          purpose: record?.purpose ?? '',
          voucherDate: record ? dayjs(record.voucherDate) : dayjs(),
          voucherNo: record?.voucherNo ?? '',
          conclusion: record?.conclusion ?? '',
          handled: record?.handled ?? false,
        }}
      >
        <div className="voucher-title">
          <h2>Bảng kiểm kê công cụ dụng cụ</h2>
        </div>
        <Tabs
          size="small"
          items={[
            {
              key: 'count',
              label: 'Kiểm kê',
              children: (
                <div className="po-header">
                  <fieldset className="po-box">
                    <legend>Thông tin chung</legend>
                    <Form.Item name="purpose" label="Mục đích">
                      <Input />
                    </Form.Item>
                    <Form.Item label="Kiểm kê đến ngày">
                      <Input disabled aria-label="Kiểm kê đến ngày" style={{ width: 150 }} value={dayjs(countDate).format('DD/MM/YYYY')} />
                    </Form.Item>
                    <Form.Item label="Tham chiếu">
                      <span className="po-refs">{references.join(', ')}</span>
                      <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
                    </Form.Item>
                  </fieldset>
                  <fieldset className="po-box">
                    <legend>Chứng từ</legend>
                    <Form.Item name="voucherNo" label="Số">
                      <Input />
                    </Form.Item>
                    <Form.Item name="voucherDate" label="Ngày">
                      <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item label="Giờ">
                      <Input disabled aria-label="Giờ" value={voucherTime} />
                    </Form.Item>
                  </fieldset>
                </div>
              ),
            },
            {
              key: 'members',
              label: 'Thành viên tham gia',
              children: <EditableListGrid<ToolStocktakeMember> rows={members} columns={memberColumns} createRow={createEmptyStocktakeMember} onChange={setMembers} readOnly={readOnly} height={140} />,
            },
            {
              key: 'result',
              label: 'Kết quả xử lý',
              children: (
                <>
                  <Form.Item name="conclusion" label="Kết luận">
                    <Input.TextArea rows={3} />
                  </Form.Item>
                  <Form.Item name="handled" valuePropName="checked" label=" ">
                    <Checkbox>Đã xử lý kiến nghị</Checkbox>
                  </Form.Item>
                </>
              ),
            },
          ]}
        />
      </Form>
      <div className="page-detail-tab">1. Công cụ dụng cụ</div>
      <div className="stocktake-grid">
        <DataGrid<StocktakeRow>
          rowData={rows}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          getRowId={(p) => p.data.id}
          onCellValueChanged={changed}
          pinnedBottomRowData={totalRow}
          singleClickEdit
          stopEditingWhenCellsLoseFocus
        />
      </div>
      <p className="cost-pick-note">
        Kiểm kê chỉ ghi nhận kết quả, không tự đổi số lượng trên sổ. Muốn giảm CCDC thì chọn kiến nghị "Ghi giảm", nhập số lượng xử lý, cất rồi bấm nút "Ghi giảm" trên thanh công cụ. Kiến nghị xử lý "Sửa chữa" là
        [GIẢ ĐỊNH]; CCDC kiểm kê thừa chưa có nút ghi tăng, hãy ghi tăng ở menu Ghi tăng.
      </p>
      {pickingReference && (
        <ReferencePickerModal picked={references} onPick={(added) => setReference([...references, ...added].join(', '))} onClose={() => setPickingReference(false)} />
      )}
      {decreasing && <ToolDecreaseFormModal initial={{ mode: 'create', prefill: decreasing }} onClose={() => setDecreasing(null)} />}
    </>
  );
}
