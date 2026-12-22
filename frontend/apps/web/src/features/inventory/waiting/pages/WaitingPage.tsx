import { useMemo, useRef, useState } from 'react';
import {
  CheckSquareOutlined,
  EyeOutlined,
  FileExcelOutlined,
  FilterOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type { ColDef, GridApi, RowSelectionOptions } from 'ag-grid-community';
import type { ID, WaitingLine } from '@foodland/shared';
import { useEmployees } from '@/features/catalog/employees';
import { SalesVoucherFormModal, type SalesFormMode } from '@/features/sales/sales-vouchers';
import { DataGrid } from '@/shared/grid';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { Toolbar, type ToolbarAction } from '@/shared/ui';
import { AllocateModal } from '../components/AllocateModal';
import { groupKey } from '../config/allocation';
import { useWaiting } from '../hooks/useWaiting';
import { exportGrid } from '@/shared/grid/exportGrid';

type Row = WaitingLine & { available: number; employeeName: string };

const SELECTION: RowSelectionOptions = {
  mode: 'multiRow',
  selectAll: 'filtered',
  enableClickSelection: true,
};
const DEFAULT_COL_DEF: ColDef = {};

const quantity = {
  type: 'rightAligned',
  filter: 'agNumberColumnFilter',
  valueFormatter: (p: { value: unknown }) => fmtNumber(p.value as number),
};

const columns: ColDef<Row>[] = [
  {
    field: 'orderDate',
    headerName: 'Ngày chứng từ',
    width: 130,
    cellDataType: 'dateString',
    valueFormatter: (p) => fmtDate(p.value as string | null),
  },
  { field: 'issueNo', headerName: 'Phiếu xuất', width: 120 },
  { field: 'itemCode', headerName: 'Mã hàng', width: 140 },
  { field: 'itemName', headerName: 'Tên hàng', flex: 1, minWidth: 180 },
  { field: 'quantity', headerName: 'Đang chờ', width: 110, ...quantity },
  { field: 'available', headerName: 'Tồn lấy được', width: 130, ...quantity },
  { field: 'unit', headerName: 'ĐVT', width: 80 },
  { field: 'warehouseCode', headerName: 'Kho', width: 90 },
  { field: 'customerName', headerName: 'Khách hàng', width: 220 },
  { field: 'voucherNo', headerName: 'Chứng từ bán', width: 130 },
  { field: 'employeeName', headerName: 'Nhân viên bán', width: 160 },
];

/** Kho → Chờ hàng về: mọi dòng bán chưa có phiếu nhập, xếp theo ngày chứng từ. */
export function WaitingPage() {
  const waiting = useWaiting();
  const employees = useEmployees();
  const apiRef = useRef<GridApi<Row> | null>(null);
  const [selected, setSelected] = useState<Row[]>([]);
  const [allocating, setAllocating] = useState<ID[] | null>(null);
  const [voucher, setVoucher] = useState<{ mode: SalesFormMode; id: string | null } | null>(null);

  const rows = useMemo<Row[]>(() => {
    const data = waiting.data;
    if (!data) return [];
    const names = new Map((employees.data ?? []).map((e) => [e.id, e.name]));
    return data.lines.map((line) => ({
      ...line,
      available: data.lots
        .filter((l) => groupKey(l) === groupKey(line))
        .reduce((sum, l) => sum + l.remaining, 0),
      employeeName: names.get(line.salesPersonId ?? '') ?? '',
    }));
  }, [waiting.data, employees.data]);

  const one = selected.length === 1 ? selected[0] : undefined;
  const actions: ToolbarAction[] = [
    {
      key: 'allocate',
      label: 'Phân bổ',
      icon: <CheckSquareOutlined />,
      title: 'Chọn một hoặc nhiều dòng rồi phân bổ phiếu nhập',
      disabled: !selected.some((r) => r.available > 0),
      onClick: () => setAllocating(selected.map((r) => r.id)),
    },
    {
      key: 'view',
      label: 'Chi tiết',
      icon: <EyeOutlined />,
      disabled: !one,
      onClick: () => one && setVoucher({ mode: 'view', id: one.voucherId }),
    },
    {
      key: 'reload',
      label: 'Nạp',
      icon: <ReloadOutlined />,
      onClick: () => void waiting.refetch(),
    },
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng đang hiện ra file Excel',
      onClick: () =>
        apiRef.current && exportGrid(apiRef.current, 'cho-hang-ve', 'Danh sách chờ hàng về'),
    },
    {
      key: 'clear-filter',
      label: 'Bỏ lọc cột',
      icon: <FilterOutlined />,
      onClick: () => apiRef.current?.setFilterModel(null),
    },
  ];

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <div className="page-grid">
        <DataGrid<Row>
          rowData={rows}
          columnDefs={columns}
          defaultColDef={DEFAULT_COL_DEF}
          getRowId={(p) => p.data.id}
          rowSelection={SELECTION}
          loading={waiting.isLoading}
          onGridReady={(event) => (apiRef.current = event.api)}
          onSelectionChanged={(event) => setSelected(event.api.getSelectedRows())}
          onRowDataUpdated={(event) => setSelected(event.api.getSelectedRows())}
          // Dòng bị bộ lọc cột ẩn đi thì bỏ chọn.
          onFilterChanged={(event) =>
            event.api.forEachNode((node) => {
              if (!node.displayed && node.isSelected()) node.setSelected(false);
            })
          }
          onRowDoubleClicked={(event) =>
            event.data && setVoucher({ mode: 'view', id: event.data.voucherId })
          }
        />
      </div>

      {allocating && <AllocateModal lineIds={allocating} onClose={() => setAllocating(null)} />}
      {voucher && (
        <SalesVoucherFormModal
          mode={voucher.mode}
          id={voucher.id}
          onNavigate={(id) => setVoucher((current) => current && { ...current, id })}
          onModeChange={(mode) =>
            setVoucher((current) => current && { mode, id: mode === 'create' ? null : current.id })
          }
          onClose={() => setVoucher(null)}
        />
      )}
    </div>
  );
}
