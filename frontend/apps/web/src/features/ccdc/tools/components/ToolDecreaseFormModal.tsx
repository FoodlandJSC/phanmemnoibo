import { useEffect, useMemo, useState } from 'react';
import { SearchOutlined } from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import {
  splitReferences,
  uid,
  TOOL_DECREASE_REASON_LABEL,
  type ToolDecreaseCandidate,
  type ToolDecreaseLine,
  type ToolDecreaseReason,
  type ToolDecreaseVoucher,
  type ToolDecreaseVoucherInput,
} from '@foodland/shared';
import { ReferencePickerModal } from '@/features/vouchers/reference-picker';
import { EditableListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Form, Input, Modal, Select, Spin, Toolbar, useAppApi, withAccess } from '@/shared/ui';
import { toolDecreasesApi } from '../api/toolDecreasesApi';
import { decreaseColumns, lineOfCandidate, NO_UNIT, repriceLines, type DecreaseRow } from '../config/decreaseRows';
import { useDecreaseCandidates, useDeleteToolDecrease, useSaveToolDecrease, useToolDecrease } from '../hooks/useToolDecreases';
import { voucherActions } from './voucherActions';

export type DecreaseMode = 'view' | 'edit' | 'create';

/** Lập sẵn từ phiếu kiểm kê: `lines` chỉ cần CCDC, đơn vị và số lượng. */
export interface DecreasePrefill {
  reason: ToolDecreaseReason;
  referenceNote: string;
  stocktakeId: string;
  lines: { toolId: string; departmentCode: string; quantity: number }[];
}

interface Props {
  initial: { mode: 'create'; prefill?: DecreasePrefill } | { mode: 'view' | 'edit'; id: string };
  ids?: string[];
  onClose: () => void;
}

type FormValues = { reason: ToolDecreaseReason; voucherDate: Dayjs; voucherNo: string };
type State = { mode: DecreaseMode; id: string | null; round: number; prefill?: DecreasePrefill };

/** "Ghi giảm công cụ dụng cụ" theo ảnh MISA 14/12/2026. */
function ToolDecreaseFormModalView({ initial, ids = [], onClose }: Props) {
  const [state, setState] = useState<State>(() =>
    initial.mode === 'create' ? { mode: 'create', id: null, round: 0, prefill: initial.prefill } : { mode: initial.mode, id: initial.id, round: 0 },
  );
  const creating = state.mode === 'create';
  const record = useToolDecrease(creating ? null : state.id);
  // Sửa chứng từ thì số đang dùng không tính phần của chính nó.
  const candidates = useDecreaseCandidates(creating ? undefined : (state.id ?? undefined));
  const waiting = candidates.isFetching || !candidates.data || (!creating && (record.isFetching || !record.data));
  return (
    <Modal open width="min(1180px, 97vw)" footer={null} closable={false} maskClosable={false} style={{ top: 8 }}>
      {waiting ? (
        <Spin />
      ) : (
        <DecreaseForm
          key={`${creating ? 'new' : state.id}-${state.round}`}
          state={state}
          record={creating ? undefined : record.data}
          candidates={candidates.data!}
          ids={ids}
          setState={setState}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

export const ToolDecreaseFormModal = withAccess(['tools'], ToolDecreaseFormModalView);

function DecreaseForm({
  state,
  record,
  candidates,
  ids,
  setState,
  onClose,
}: {
  state: State;
  record?: ToolDecreaseVoucher;
  candidates: ToolDecreaseCandidate[];
  ids: string[];
  setState: (next: State | ((current: State) => State)) => void;
  onClose: () => void;
}) {
  const { message, modal } = useAppApi();
  const [form] = Form.useForm<FormValues>();
  const save = useSaveToolDecrease();
  const remove = useDeleteToolDecrease();
  const readOnly = state.mode === 'view';
  const prefill = state.prefill;

  const [lines, setLines] = useState<ToolDecreaseLine[]>(() => {
    if (record) return record.lines;
    if (!prefill) return [];
    const picked = prefill.lines.flatMap((p) => {
      const c = candidates.find((x) => x.toolId === p.toolId && x.departmentCode === p.departmentCode);
      return c ? [lineOfCandidate(c, p.quantity)] : [];
    });
    return repriceLines(picked, candidates);
  });
  const [reference, setReference] = useState(record?.referenceNote ?? prefill?.referenceNote ?? '');
  const [pickingReference, setPickingReference] = useState(false);
  const references = splitReferences(reference);

  useEffect(() => {
    if (record) return;
    void toolDecreasesApi.nextNo().then((voucherNo) => form.setFieldsValue({ voucherNo }));
  }, [record, form]);

  const columns = useMemo(() => decreaseColumns(candidates), [candidates]);

  /** Đổi mã hoặc đơn vị thì chọn lại dòng ứng viên khớp; sau mỗi thay đổi tính lại giá trị còn lại. */
  const change = (next: DecreaseRow[], edited?: { id: string; field: string }) => {
    const rows = next.map((row) => {
      if (!edited || row.id !== edited.id) return row;
      if (edited.field === 'code') {
        const first = candidates.find((c) => c.code === row.code);
        return first ? { ...lineOfCandidate(first), id: row.id, quantity: row.quantity || 1 } : row;
      }
      if (edited.field === 'departmentName') {
        const name = row.departmentName === NO_UNIT ? '' : row.departmentName;
        const c = candidates.find((x) => x.code === row.code && x.departmentName === name);
        return c ? { ...row, departmentCode: c.departmentCode, toolId: c.toolId } : row;
      }
      return row;
    });
    setLines(repriceLines(rows, candidates));
  };

  const submit = async () => {
    const values = form.getFieldsValue(true) as FormValues;
    const input: ToolDecreaseVoucherInput = {
      voucherNo: values.voucherNo ?? '',
      voucherDate: values.voucherDate.format(ISO_DATE),
      reason: values.reason,
      referenceNote: reference,
      stocktakeId: record?.stocktakeId ?? prefill?.stocktakeId ?? null,
      lines: lines.filter((l) => l.toolId),
    };
    try {
      const saved = await save.mutateAsync({ id: record?.id, input });
      message.success('Đã lưu chứng từ ghi giảm.');
      setState((s) => ({ mode: 'view', id: saved.id, round: s.round + 1 }));
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không lưu được.');
    }
  };

  const handleDelete = () => {
    if (!record) return;
    modal.confirm({
      title: 'Xóa chứng từ ghi giảm',
      content: `Xóa ${record.voucherNo}? Số lượng và giá trị của các CCDC sẽ trở lại.`,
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

  const actions = voucherActions({
    readOnly,
    hasRecord: !!record,
    saving: save.isPending,
    index: record ? ids.indexOf(record.id) : -1,
    ids,
    onNavigate: (id) => setState((s) => ({ mode: 'view', id, round: s.round + 1 })),
    onAdd: () => setState((s) => ({ mode: 'create', id: null, round: s.round + 1 })),
    onEdit: () => setState((s) => ({ ...s, mode: 'edit' })),
    onSave: () => void submit(),
    onDelete: handleDelete,
    onUndo: () => (record ? setState((s) => ({ mode: 'view', id: record.id, round: s.round + 1 })) : onClose()),
    onReload: () => setState((s) => ({ ...s, round: s.round + 1 })),
    onClose,
    notReady: () => message.info('Chức năng này chưa làm ở bước đầu.'),
  });

  const sum = (pick: (l: ToolDecreaseLine) => number) => lines.reduce((s, l) => s + pick(l), 0);
  const totalRow: DecreaseRow[] = [
    { id: '__total__', totalLabel: `Số dòng = ${lines.length}`, quantityInUse: sum((l) => l.quantityInUse), quantity: sum((l) => l.quantity), remainingValue: sum((l) => l.remainingValue) } as DecreaseRow,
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
          reason: record?.reason ?? prefill?.reason ?? 'disposal',
          voucherDate: record ? dayjs(record.voucherDate) : dayjs(),
          voucherNo: record?.voucherNo ?? '',
        }}
      >
        <div className="voucher-title">
          <h2>Ghi giảm công cụ dụng cụ</h2>
        </div>
        <div className="po-header">
          <fieldset className="po-box">
            <legend>Thông tin chung</legend>
            <Form.Item name="reason" label="Lý do ghi giảm">
              <Select options={(Object.keys(TOOL_DECREASE_REASON_LABEL) as ToolDecreaseReason[]).map((k) => ({ value: k, label: TOOL_DECREASE_REASON_LABEL[k] }))} />
            </Form.Item>
            <Form.Item label="Tham chiếu">
              <span className="po-refs">{references.join(', ')}</span>
              <Button size="small" icon={<SearchOutlined />} title="Chọn chứng từ tham chiếu" disabled={readOnly} onClick={() => setPickingReference(true)} />
            </Form.Item>
          </fieldset>
          <fieldset className="po-box">
            <legend>Chứng từ</legend>
            <Form.Item name="voucherDate" label="Ngày chứng từ">
              <DatePicker format="DD/MM/YYYY" allowClear={false} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="voucherNo" label="Số chứng từ">
              <Input />
            </Form.Item>
          </fieldset>
        </div>
      </Form>
      <div className="page-detail-tab">1. Chi tiết</div>
      <EditableListGrid<DecreaseRow>
        rows={lines}
        columns={columns}
        totalRow={totalRow}
        createRow={() => ({ id: uid(), toolId: '', code: '', name: '', departmentCode: '', departmentName: '', quantityInUse: 0, quantity: 1, remainingValue: 0 })}
        onChange={change}
        readOnly={readOnly}
        height={360}
      />
      <p className="cost-pick-note">
        Giá trị còn lại của phần ghi giảm là [GIẢ ĐỊNH]: giá trị còn lại của CCDC chia đều theo số lượng còn dùng. Giá trị này được đưa vào chứng từ Phân bổ chi phí của tháng ghi giảm.
      </p>
      {pickingReference && (
        <ReferencePickerModal picked={references} onPick={(added) => setReference([...references, ...added].join(', '))} onClose={() => setPickingReference(false)} />
      )}
    </>
  );
}
