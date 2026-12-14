import { useMemo, useState } from 'react';
import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import { toolRemaining, toolRemainingPeriods, type Tool } from '@foodland/shared';
import { useToolTypes } from '@/features/ccdc/tool-types';
import { DataGrid, useListGrid } from '@/shared/grid';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { Button, Modal, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { useCostAllocations } from '../hooks/useCostAllocations';
import { useToolDecreases } from '../hooks/useToolDecreases';
import { useDeleteTool, useTools } from '../hooks/useTools';
import { ToolFormModal } from './ToolFormModal';
import { withAccess } from '@/shared/ui';

type Row = Tool & { typeName: string; allocated: number; remaining: number; remainingPeriods: number; totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const money = { type: 'rightAligned', filter: 'agNumberColumnFilter', valueFormatter: (p: { value?: unknown }) => fmtNumber(p.value as number | null) } as const;

const columns: ColDef<Row>[] = [
  { field: 'code', headerName: 'Mã CCDC', width: 130, valueFormatter: (p) => p.data?.totalLabel ?? (p.value as string) },
  { field: 'name', headerName: 'Tên CCDC', width: 240 },
  { field: 'typeName', headerName: 'Loại CCDC', width: 190 },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'recordDate', headerName: 'Ngày ghi tăng', width: 130, valueFormatter: (p) => fmtDate(p.value as string | null) },
  { field: 'quantity', headerName: 'Số lượng', width: 110, ...money },
  { field: 'amount', headerName: 'Giá trị CCDC', width: 140, ...money },
  { field: 'allocated', headerName: 'Giá trị đã phân bổ', width: 160, ...money },
  { field: 'remaining', headerName: 'Giá trị còn lại', width: 140, ...money },
  { field: 'periods', headerName: 'Số kỳ phân bổ', width: 130, ...money },
  { field: 'remainingPeriods', headerName: 'Số kỳ còn lại', width: 130, ...money },
  { field: 'pendingAccount', headerName: 'TK chờ phân bổ', width: 140 },
];

/** Menu trái "Khai báo CCDC đầu kỳ": hộp riêng để nhập, sửa, xóa CCDC đầu kỳ, không đổi trang đang đứng. */
function OpeningToolsModalView({ onClose }: { onClose: () => void }) {
  const { message, modal } = useAppApi();
  const list = useTools();
  const types = useToolTypes();
  const allocations = useCostAllocations();
  const decreases = useToolDecreases();
  const remove = useDeleteTool();
  const { selectedId, setSelectedId, gridProps } = useListGrid<Row>();
  const [form, setForm] = useState<{ id: string | null } | null>(null);

  const rows = useMemo<Row[]>(
    () =>
      (list.data ?? [])
        .filter((t) => t.isOpening)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((t) => ({
          ...t,
          typeName: types.data?.find((x) => x.id === t.typeId)?.name ?? '',
          allocated: t.amount - toolRemaining(t, allocations.data ?? [], decreases.data ?? []),
          remaining: toolRemaining(t, allocations.data ?? [], decreases.data ?? []),
          remainingPeriods: toolRemainingPeriods(t, allocations.data ?? []),
        })),
    [list.data, types.data, allocations.data, decreases.data],
  );
  const selected = rows.find((r) => r.id === selectedId);
  const totalRow = useMemo(
    () => [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${rows.length}`,
        quantity: rows.reduce((s, r) => s + r.quantity, 0),
        amount: rows.reduce((s, r) => s + r.amount, 0),
        allocated: rows.reduce((s, r) => s + r.allocated, 0),
        remaining: rows.reduce((s, r) => s + r.remaining, 0),
      } as Row,
    ],
    [rows],
  );

  const handleDelete = () => {
    if (!selected) return;
    modal.confirm({
      title: 'Xóa CCDC đầu kỳ',
      content: `Bạn có chắc muốn xóa "${selected.code} - ${selected.name}" không?`,
      okText: 'Xóa',
      cancelText: 'Không',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await remove.mutateAsync(selected.id);
          setSelectedId(null);
          message.success('Đã xóa.');
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Không xóa được.');
        }
      },
    });
  };

  const actions: ToolbarAction[] = [
    { key: 'add', label: 'Thêm', icon: <PlusOutlined />, onClick: () => setForm({ id: null }) },
    { key: 'edit', label: 'Sửa', icon: <EditOutlined />, disabled: !selected, onClick: () => selected && setForm({ id: selected.id }) },
    { key: 'delete', label: 'Xóa', icon: <DeleteOutlined />, danger: true, disabled: !selected, onClick: handleDelete },
  ];

  return (
    <Modal
      open
      title="Khai báo CCDC đầu kỳ"
      width="min(1280px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <Toolbar actions={actions} />
      <div style={{ height: '56vh' }}>
        <DataGrid<Row>
          {...gridProps}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={list.isFetching}
          onRowDoubleClicked={(event) => event.data && !event.node.rowPinned && setForm({ id: event.data.id })}
        />
      </div>
      {form && <ToolFormModal id={form.id} opening onClose={() => setForm(null)} />}
    </Modal>
  );
}

export const OpeningToolsModal = withAccess(['tools'], OpeningToolsModalView);
