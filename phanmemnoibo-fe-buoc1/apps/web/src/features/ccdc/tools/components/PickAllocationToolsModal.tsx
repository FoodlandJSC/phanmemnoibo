import { useMemo, useState } from 'react';
import { uid, type CostAllocationItem, type CostDistribution, type Tool } from '@foodland/shared';
import type { ColDef } from 'ag-grid-community';
import { EditableListGrid } from '@/shared/grid';
import { fmtDate } from '@/shared/lib/format';
import { Button, Checkbox, Modal, Table, useAppApi } from '@/shared/ui';

interface Target {
  id: string;
  objectCode: string;
  rate: number;
  expenseAccount: string;
  expenseItem: string;
  statCode: string;
}

const newTarget = (): Target => ({ id: uid(), objectCode: '', rate: 100, expenseAccount: '6423', expenseItem: '', statCode: '' });

/** "Chọn công cụ dụng cụ để phân bổ": đặt cùng một cách chia (đối tượng, tỷ lệ) cho nhiều CCDC. */
export function PickAllocationToolsModal({
  items,
  distributions,
  tools,
  departments,
  accounts,
  expenseItems,
  onApply,
  onClose,
}: {
  items: CostAllocationItem[];
  distributions: CostDistribution[];
  tools: Tool[];
  departments: { code: string; name: string }[];
  accounts: string[];
  expenseItems: string[];
  onApply: (distributions: CostDistribution[]) => void;
  onClose: () => void;
}) {
  const { message } = useAppApi();
  const [includeDone, setIncludeDone] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);

  const rows = items.filter((i) => includeDone || !distributions.some((d) => d.toolId === i.toolId));
  const toolOf = (id: string) => tools.find((t) => t.id === id);

  const columns = useMemo<ColDef<Target>[]>(() => {
    const pick = (values: string[]) => ({ cellEditor: 'agSelectCellEditor', cellEditorParams: { values } });
    return [
      { field: 'objectCode', headerName: 'Đối tượng phân bổ', width: 170, ...pick(departments.map((d) => d.code)) },
      { field: 'rate', headerName: 'Tỷ lệ phân bổ', width: 130, type: 'rightAligned', cellEditor: 'agNumberCellEditor', cellEditorParams: { min: 0, max: 100 } },
      { field: 'expenseAccount', headerName: 'TK chi phí', width: 110, ...pick(accounts) },
      { field: 'expenseItem', headerName: 'Khoản mục CP', width: 130, ...pick(['', ...expenseItems]) },
      { field: 'statCode', headerName: 'Mã thống kê', width: 120 },
    ];
  }, [departments, accounts, expenseItems]);

  const confirm = () => {
    const chosen = rows.filter((r) => picked.includes(r.toolId));
    const valid = targets.filter((t) => t.objectCode);
    if (chosen.length === 0) return void message.error('Chọn CCDC ở bên trái.');
    if (valid.length === 0) return void message.error('Thêm đối tượng phân bổ ở bên phải.');
    if (new Set(valid.map((t) => `${t.objectCode}|${t.expenseAccount}|${t.expenseItem}|${t.statCode}`)).size < valid.length) {
      return void message.error('Có đối tượng phân bổ bị khai hai dòng giống nhau.');
    }
    if (Math.abs(valid.reduce((s, t) => s + (Number(t.rate) || 0), 0) - 100) > 0.01) return void message.error('Tổng tỷ lệ phân bổ phải bằng 100%.');
    const ids = new Set(chosen.map((c) => c.toolId));
    onApply([
      ...distributions.filter((d) => !ids.has(d.toolId)),
      ...chosen.flatMap((c) =>
        valid.map((t) => ({
          id: uid(),
          toolId: c.toolId,
          objectCode: t.objectCode,
          objectName: departments.find((d) => d.code === t.objectCode)?.name ?? '',
          rate: Number(t.rate) || 0,
          expenseAccount: t.expenseAccount,
          expenseItem: t.expenseItem,
          statCode: t.statCode,
        })),
      ),
    ]);
    onClose();
  };

  return (
    <Modal
      open
      title="Chọn công cụ dụng cụ để phân bổ"
      width="min(1280px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="help" onClick={() => message.info('Chức năng này chưa làm ở bước đầu.')}>
          Giúp
        </Button>,
        <Button key="ok" type="primary" onClick={confirm}>
          Đồng ý
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <Checkbox checked={includeDone} onChange={(event) => setIncludeDone(event.target.checked)}>
        Lấy các CCDC đã phân bổ
      </Checkbox>
      <div className="picker-note">
        Khi tích "Lấy các CCDC đã phân bổ" thì lấy cả các CCDC đã có ở danh sách phân bổ trên chứng từ. Muốn thiết lập lại từ đầu và chỉ lọc
        CCDC chưa phân bổ thì dùng "Loại bỏ tất cả CCDC". Chọn CCDC bên trái để phân bổ cho các đối tượng bên phải theo tỷ lệ %; tổng tỷ lệ phải bằng 100%.
      </div>
      <div className="pick-split">
        <Table<CostAllocationItem>
          size="small"
          pagination={false}
          rowKey="toolId"
          dataSource={rows}
          scroll={{ x: 900, y: 320 }}
          rowSelection={{ selectedRowKeys: picked, onChange: (keys) => setPicked(keys as string[]) }}
          columns={[
            { title: 'Mã CCDC', width: 120, render: (_, r) => r.code },
            { title: 'Tên CCDC', width: 200, render: (_, r) => r.name },
            { title: 'Loại CCDC', width: 160, render: (_, r) => r.typeName },
            { title: 'Số chứng từ', width: 120, render: (_, r) => toolOf(r.toolId)?.voucherNo },
            { title: 'Ngày chứng từ', width: 120, render: (_, r) => fmtDate(toolOf(r.toolId)?.recordDate ?? null) },
            { title: 'Đơn vị sử dụng', width: 180, render: (_, r) => toolOf(r.toolId)?.usages.map((u) => u.departmentName).join(', ') },
          ]}
        />
        <EditableListGrid<Target> rows={targets} columns={columns} createRow={newTarget} onChange={setTargets} height={360} />
      </div>
    </Modal>
  );
}
