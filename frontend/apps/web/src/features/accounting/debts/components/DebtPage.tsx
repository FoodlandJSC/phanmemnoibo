import { useCallback, useMemo, useState } from 'react';
import { FileExcelOutlined, FilterOutlined, MailOutlined, ProfileOutlined, WalletOutlined, FileDoneOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import {
  AGING_LABELS,
  DEBT_STATUS_LABEL,
  OVERDUE_AGING_LABELS,
  debtAging,
  isOverdue,
  type AgingFilter,
  type DebtDoc,
  type DebtKind,
  type DebtStatus,
} from '@foodland/shared';
import { useGroupNames } from '@/features/catalog/partner-groups';
import { CashVoucherFormModal, SettleModal, type CashFormMode } from '@/features/cash/cash-vouchers';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import { DataGrid, useListGrid } from '@/shared/grid';
import dayjs from '@/shared/lib/dayjs';
import { fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Select, Tabs, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { docColumns, docTotalRow, partnerColumns, type DebtDocRow, type DebtGridRow } from '../config/columns';
import { useDebts } from '../hooks/useDebts';
import { exportGrid } from '@/shared/grid/exportGrid';

const GRID_DEFAULT_COL_DEF: ColDef = {};
const DETAIL_COL_DEF: ColDef = { filter: false, floatingFilter: false, sortable: false };

const AGE_OPTIONS: { value: AgingFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'before', label: 'Trước hạn' },
  { value: 'overdue', label: 'Quá hạn' },
];
const STATUS_OPTIONS: { value: DebtStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  ...(Object.entries(DEBT_STATUS_LABEL) as [DebtStatus, string][]).map(([value, label]) => ({ value, label })),
];

const balanceOf = (row: DebtGridRow) => row.balance;

type OpenDoc = ViewedDoc | { kind: 'cashVoucher'; id: string | null; mode: CashFormMode };

/** Bán hàng → Công nợ (phải thu) và Mua hàng → Công nợ (phải trả). */
export function DebtPage({ kind }: { kind: DebtKind }) {
  const { message } = useAppApi();
  const receivable = kind === 'receivable';
  const groupNames = useGroupNames();
  const { apiRef, selectedId, stats, gridProps } = useListGrid<DebtGridRow>(balanceOf);
  const [asOf, setAsOf] = useState(() => dayjs());
  const [age, setAge] = useState<AgingFilter>('all');
  const [status, setStatus] = useState<DebtStatus | 'all'>('all');
  const [applied, setApplied] = useState(() => ({ asOf: dayjs().format(ISO_DATE), age: 'all' as AgingFilter, status: 'all' as DebtStatus | 'all' }));
  const [doc, setDoc] = useState<OpenDoc | null>(null);

  const debts = useDebts(kind, applied.asOf);
  const [collecting, setCollecting] = useState(false);

  const rows = useMemo<DebtGridRow[]>(
    () =>
      (debts.data ?? [])
        .filter((row) => {
          // Lọc theo tuổi nợ, tình trạng: giữ đối tượng có hóa đơn còn nợ khớp.
          const open = row.docs.filter((d) => d.outstanding > 0);
          const matchAge = (d: DebtDoc) =>
            applied.age === 'all' || (applied.age === 'overdue') === isOverdue(d, applied.asOf);
          const matchStatus = (d: DebtDoc) => applied.status === 'all' || d.status === applied.status;
          return (applied.age === 'all' && applied.status === 'all') || open.some((d) => matchAge(d) && matchStatus(d));
        })
        .map((row) => ({ ...row, id: row.partnerId, groupNames: groupNames(row.groupCodes) })),
    [debts.data, applied, groupNames],
  );
  const selected = rows.find((r) => r.id === selectedId);
  const docs = useMemo<DebtDocRow[]>(() => selected?.docs ?? [], [selected]);

  const openDoc = useCallback(
    (d: DebtDoc) => {
      if (d.docKind === 'opening') message.info('Số dư đầu kỳ, xem và sửa ở Nghiệp vụ → Nhập số dư ban đầu.');
      else setDoc({ kind: d.docKind, id: d.docId, mode: 'view' } as OpenDoc);
    },
    [message],
  );
  const columns = useMemo(() => partnerColumns(kind), [kind]);
  const detailColumns = useMemo(() => docColumns(kind, openDoc), [kind, openDoc]);
  const aging = useMemo(() => debtAging(docs, applied.asOf), [docs, applied.asOf]);

  const handleFetch = () => {
    const next = { asOf: asOf.format(ISO_DATE), age, status };
    if (JSON.stringify(next) === JSON.stringify(applied)) void debts.refetch();
    setApplied(next);
  };
  const notReady = () => message.info('Chức năng này chưa làm ở bước đầu.');

  const actions: ToolbarAction[] = [
    ...(receivable
      ? [
          { key: 'total', label: 'Tổng công nợ', icon: <ProfileOutlined />, onClick: notReady },
          { key: 'confirm', label: 'Xác nhận nợ', icon: <FileDoneOutlined />, disabled: !selected, onClick: notReady },
          { key: 'notice', label: 'Thông báo nợ', icon: <MailOutlined />, disabled: !selected, onClick: notReady },
          { key: 'collect', label: 'Thu tiền', icon: <WalletOutlined />, disabled: !selected, onClick: () => setCollecting(true) },
        ]
      : []),
    {
      key: 'export',
      label: 'Xuất excel',
      icon: <FileExcelOutlined />,
      title: 'Xuất bảng đang hiện ra file Excel',
      onClick: () => apiRef.current && exportGrid(apiRef.current, receivable ? 'cong-no-phai-thu' : 'cong-no-phai-tra', receivable ? 'Công nợ phải thu' : 'Công nợ phải trả'),
    },
    { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => apiRef.current?.setFilterModel(null) },
  ];

  const totalRow = useMemo(() => {
    const sum = (of: (r: DebtGridRow) => number) => rows.reduce((total, r) => total + of(r), 0);
    return [
      {
        id: '__total__',
        totalLabel: `Số dòng = ${stats.count}`,
        invoiceOutstanding: sum((r) => r.invoiceOutstanding),
        other: sum((r) => r.other),
        balance: stats.sum,
        docs: [],
        groupCodes: [],
      } as unknown as DebtGridRow,
    ];
  }, [rows, stats]);

  const close = () => {
    setDoc(null);
    void debts.refetch();
  };
  const panel = (title: string, labels: readonly string[], values: number[], prefix: string, noDue?: number) => (
    <div className="debt-aging-box">
      <strong>{title}</strong>
      {noDue !== undefined && (
        <div>
          <span>Không có hạn nợ</span>
          <span>{fmtNumber(noDue)}</span>
        </div>
      )}
      {labels.map((label, i) => (
        <div key={label}>
          <span>{prefix} {label}</span>
          <span>{fmtNumber(values[i] ?? 0)}</span>
        </div>
      ))}
    </div>
  );

  const detailGrid = (
    <DataGrid<DebtDocRow>
      rowData={docs}
      columnDefs={detailColumns}
      defaultColDef={DETAIL_COL_DEF}
      getRowId={(p) => p.data.id}
      pinnedBottomRowData={docTotalRow(docs)}
    />
  );
  const analysis = (
    <div className="debt-aging">
      {panel('Phân tích nợ trước hạn', AGING_LABELS, aging.before, 'Trước hạn', aging.noDue)}
      {panel('Phân tích nợ quá hạn', OVERDUE_AGING_LABELS, aging.overdue, 'Quá hạn')}
      <div className="debt-aging-box">
        <strong>Phân tích tình trạng nợ</strong>
        {(Object.keys(DEBT_STATUS_LABEL) as DebtStatus[]).map((key) => (
          <div key={key}>
            <span>{DEBT_STATUS_LABEL[key]}</span>
            <span>{fmtNumber(aging.status[key])}</span>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <div className="filter-bar">
        <label>Đến ngày</label>
        <DatePicker size="small" allowClear={false} format="DD/MM/YYYY" value={asOf} onChange={(d) => d && setAsOf(d)} />
        <Button size="small" onClick={notReady}>
          Chọn tài khoản
        </Button>
        <span>{receivable ? '131' : '331'}</span>
        {receivable && (
          <>
            <label>PT theo tuổi nợ</label>
            <Select size="small" style={{ width: 150 }} value={age} options={AGE_OPTIONS} onChange={setAge} />
            <label>Tình trạng</label>
            <Select size="small" style={{ width: 170 }} value={status} options={STATUS_OPTIONS} onChange={setStatus} />
          </>
        )}
        <Button type="primary" size="small" loading={debts.isFetching} onClick={handleFetch}>
          Lấy dữ liệu
        </Button>
      </div>
      <div className="page-grid">
        <DataGrid<DebtGridRow>
          {...gridProps}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={GRID_DEFAULT_COL_DEF}
          pinnedBottomRowData={totalRow}
          loading={debts.isFetching}
        />
      </div>

      {receivable ? (
        <div className="page-detail detail-tabs">
          <Tabs
            size="small"
            items={[
              { key: 'aging', label: 'Phân tích nợ theo hóa đơn', children: analysis },
              { key: 'detail', label: 'Chi tiết', children: detailGrid },
            ]}
          />
        </div>
      ) : (
        <>
          <div className="page-detail-tab">Chi tiết</div>
          <div className="page-detail">{detailGrid}</div>
        </>
      )}

      <DocViewer doc={doc && doc.kind !== 'cashVoucher' ? doc : null} onChange={setDoc} onClose={close} />
      {doc?.kind === 'cashVoucher' && (
        <CashVoucherFormModal
          mode={doc.mode}
          id={doc.id}
          kind="receipt"
          onNavigate={(id) => setDoc((d) => d && { ...d, id })}
          onModeChange={(mode) => setDoc((d) => d && { kind: 'cashVoucher', mode, id: mode === 'create' ? null : d.id })}
          onClose={close}
        />
      )}
      {collecting && (
        <SettleModal
          kind="collect"
          initialPartnerId={selected?.partnerId}
          onClose={() => {
            setCollecting(false);
            void debts.refetch();
          }}
        />
      )}
    </div>
  );
}
