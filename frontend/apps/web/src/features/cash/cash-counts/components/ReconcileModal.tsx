import { useMemo, useState } from 'react';
import { FileExcelOutlined, LogoutOutlined, QuestionCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ColDef, ColGroupDef } from 'ag-grid-community';
import type { CashKind, CashReconcileRow } from '@foodland/shared';
import { CashVoucherFormModal, type CashFormMode } from '@/features/cash/cash-vouchers';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import { DataGrid } from '@/shared/grid';
import { downloadExcel, excelDate, excelNumber } from '@/shared/lib/excel';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import dayjs from '@/shared/lib/dayjs';
import { Button, Form, Input, Modal, useAppApi } from '@/shared/ui';
import { useReconcile } from '../hooks/useCashCounts';

type Row = CashReconcileRow & { totalLabel?: string };

const GRID_DEFAULT_COL_DEF: ColDef = {};
const number = (p: { value?: unknown }) => fmtNumber(p.value as number | null);

/**
 * "Đối chiếu chênh lệch ghi chép giữa kế toán và thủ quỹ" (ảnh MISA): mọi phiếu trên sổ kế toán đến ngày kiểm kê,
 * cạnh số quỹ của thủ quỹ. Chưa có "Ghi sổ quỹ" nên phần số quỹ để trống, chênh lệch bằng cả số tiền `[GIẢ ĐỊNH]`.
 */
export function ReconcileModal({ toDate, onClose }: { toDate: string; onClose: () => void }) {
  const { message } = useAppApi();
  const data = useReconcile(toDate);
  const [cash, setCash] = useState<{ mode: CashFormMode; id: string; kind: CashKind } | null>(null);
  const [doc, setDoc] = useState<ViewedDoc | null>(null);

  const open = (row: Row) => {
    if (row.source === 'cash') setCash({ mode: 'view', id: row.id, kind: row.kind });
    else setDoc({ kind: row.source, id: row.id, mode: 'view' } as ViewedDoc);
  };

  const columns = useMemo<(ColDef<Row> | ColGroupDef<Row>)[]>(
    () => [
      {
        headerName: 'Số kế toán',
        headerClass: 'header-center',
        children: [
          {
            field: 'postingDate',
            headerName: 'Ngày hạch toán',
            width: 130,
            cellStyle: { textAlign: 'center' },
            valueFormatter: (p) => p.data?.totalLabel ?? fmtDate(p.value as string | null),
          },
          {
            field: 'voucherNo',
            headerName: 'Số chứng từ',
            width: 120,
            cellRenderer: (p: { data?: Row; node: { rowPinned?: string } }) =>
              p.node.rowPinned || !p.data ? null : (
                <a onClick={() => p.data && open(p.data)}>{p.data.voucherNo}</a>
              ),
          },
          { field: 'description', headerName: 'Diễn giải trên số kế toán', width: 300 },
        ],
      },
      {
        headerName: 'Số quỹ',
        headerClass: 'header-center',
        children: [
          { colId: 'cashDate', headerName: 'Ngày ghi sổ quỹ', width: 130, valueGetter: () => '' },
          { colId: 'cashNo', headerName: 'Số chứng từ', width: 120, valueGetter: () => '' },
        ],
      },
      { field: 'amount', headerName: 'Số tiền trên số kế toán', width: 170, type: 'rightAligned', valueFormatter: number },
      { colId: 'cashAmount', headerName: 'Số tiền trên số quỹ', width: 160, type: 'rightAligned', valueGetter: () => 0, valueFormatter: number },
      { colId: 'difference', headerName: 'Chênh lệch', flex: 1, minWidth: 150, type: 'rightAligned', valueGetter: (p) => p.data?.amount ?? 0, valueFormatter: number },
    ],
    // `open` chỉ dùng setState nên không đổi giữa các lần render.
    [],
  );

  const rows = data.data ?? [];
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${rows.length}`, amount: total } as unknown as Row],
    [rows.length, total],
  );

  const exportTable = () =>
    void downloadExcel({
      fileName: 'doi-chieu-quy',
      title: 'Đối chiếu quỹ',
      columns: [
        { header: 'Ngày hạch toán', width: 130, align: 'center' },
        { header: 'Số chứng từ', width: 130 },
        { header: 'Diễn giải', width: 320 },
        { header: 'Số tiền trên sổ kế toán', width: 170, align: 'right' },
        { header: 'Số tiền trên sổ quỹ', width: 160, align: 'right' },
        { header: 'Chênh lệch', width: 130, align: 'right' },
      ],
      rows: rows.map((r) => ({ cells: [excelDate(r.postingDate), r.voucherNo, r.description, excelNumber(r.amount), excelNumber(0), excelNumber(r.amount)] })),
    });

  return (
    <>
      <Modal
        open
        title="Đối chiếu chênh lệch ghi chép giữa kế toán và thủ quỹ"
        width="min(1280px, 97vw)"
        maskClosable={false}
        onCancel={onClose}
        footer={[
          <Button key="help" icon={<QuestionCircleOutlined />} onClick={() => message.info('Chức năng này chưa làm ở bước đầu.')}>
            Giúp
          </Button>,
          <div key="spacer" style={{ flex: 1 }} />,
          <Button key="reload" icon={<ReloadOutlined />} onClick={() => void data.refetch()}>
            Nạp
          </Button>,
          <Button key="export" icon={<FileExcelOutlined />} onClick={exportTable}>
            Xuất excel
          </Button>,
          <Button key="close" icon={<LogoutOutlined />} onClick={onClose}>
            Đóng
          </Button>,
        ]}
        styles={{ footer: { display: 'flex', gap: 8 } }}
      >
        <Form layout="horizontal" labelCol={{ flex: '80px' }} labelAlign="left" colon={false} component="div" className="po-form reconcile-head">
          <Form.Item label="Đến ngày">
            <Input disabled value={dayjs(toDate).format('DD/MM/YYYY')} style={{ width: 150 }} />
          </Form.Item>
          <Form.Item label="Loại tiền">
            <Input disabled value="VND" style={{ width: 150 }} />
          </Form.Item>
        </Form>
        <div className="reconcile-grid">
          <DataGrid<Row>
            rowData={rows}
            columnDefs={columns}
            defaultColDef={GRID_DEFAULT_COL_DEF}
            getRowId={(p) => p.data.id}
            pinnedBottomRowData={totalRow}
            loading={data.isFetching}
          />
        </div>
      </Modal>
      {cash && (
        <CashVoucherFormModal
          mode={cash.mode}
          id={cash.id}
          kind={cash.kind}
          onNavigate={(id) => setCash((c) => c && { ...c, id })}
          onModeChange={(mode) => setCash((c) => c && { ...c, mode })}
          onClose={() => setCash(null)}
        />
      )}
      <DocViewer doc={doc} onChange={setDoc} onClose={() => setDoc(null)} />
    </>
  );
}
