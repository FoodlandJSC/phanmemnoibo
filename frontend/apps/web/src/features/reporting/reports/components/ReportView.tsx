import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseOutlined, FileExcelOutlined, FilterOutlined, PrinterOutlined, ReloadOutlined, SettingOutlined } from '@ant-design/icons';
import type { ReportParams, ReportRow } from '@foodland/shared';
import { BankTransferFormModal, CashVoucherFormModal, type CashFormMode } from '@/features/cash/cash-vouchers';
import { ToolFormModal } from '@/features/ccdc/tools';
import { IssueFormModal, ReceiptFormModal, SalesIssueFormModal, type IssueFormMode } from '@/features/inventory/stock-vouchers';
import { TransferFormModal } from '@/features/inventory/transfers';
import { PurchaseOrderFormModal } from '@/features/purchasing/purchase-orders';
import { SalesOrderFormModal, type SalesOrderFormMode } from '@/features/sales/sales-orders';
import { DocViewer, type ViewedDoc } from '@/features/vouchers/doc-viewer';
import { downloadExcel } from '@/shared/lib/excel';
import { Alert, Empty, Spin, Toolbar, useAppApi, type ToolbarAction } from '@/shared/ui';
import { subtitleOf, type ReportDef } from '../config/reports';
import { filterGroups, reportSheet, type ReportFilters } from '../config/table';
import { useReport } from '../hooks/useReports';
import { ReportTable } from './ReportTable';
import { ConfirmationSheetView, NoticeSheetView, PaperSheetView } from './Sheets';

type PurchaseOrderMode = 'view' | 'edit' | 'create';

type OpenDoc =
  | ViewedDoc
  | { kind: 'tool'; id: string }
  | { kind: 'cashVoucher'; id: string | null; mode: CashFormMode; cash?: NonNullable<ReportRow['doc']>['cash'] }
  | { kind: 'bankTransfer'; id: string | null; mode: CashFormMode }
  | { kind: 'stockSales' | 'stockReceipt' | 'stockIssue' | 'stockTransfer'; id: string | null; mode: IssueFormMode }
  | { kind: 'salesOrder'; id: string | null; mode: SalesOrderFormMode }
  | { kind: 'purchaseOrder'; id: string | null; mode: PurchaseOrderMode; formKey: number };

const VIEWED = ['salesVoucher', 'purchaseVoucher', 'salesReturn', 'purchaseReturn'];
const isViewed = (doc: OpenDoc): doc is ViewedDoc => VIEWED.includes(doc.kind);

interface ReportViewProps {
  def: ReportDef;
  params: ReportParams;
  companyName: string;
  onParams: () => void;
  onClose: () => void;
}

/** Số trang mẫu in (biên bản, thông báo, sổ) hiện một lúc trên màn hình; khi in thì lấy đủ. */
const SHEET_PREVIEW = 20;

export function ReportView({ def, params, companyName, onParams, onClose }: ReportViewProps) {
  const { message } = useAppApi();
  const report = useReport(def.id, params);
  const [filters, setFilters] = useState<ReportFilters>({});
  const [doc, setDoc] = useState<OpenDoc | null>(null);
  const [printing, setPrinting] = useState(false);
  const data = report.data;
  const groups = data?.kind === 'table' ? filterGroups(data, filters) : [];
  const sheetCount = data && data.kind !== 'table' ? data.sheets.length : 0;
  const isEmpty = data ? (data.kind === 'table' ? !data.groups.some((g) => g.rows.length) : !sheetCount) : false;
  // Bảng trống vẫn hiện tiêu đề và cột như MISA.
  const showEmptyOnly = isEmpty && data?.kind !== 'table';
  // Bảng quá nhiều cột thì in A3, in A4 chữ không đọc được.
  const wide = data?.kind === 'table' && data.columns.length > 30;

  useEffect(() => {
    if (!printing) return;
    window.print();
    setPrinting(false);
  }, [printing]);

  const openDoc = useCallback(
    (target: NonNullable<ReportRow['doc']>) => {
      if (target.kind === 'opening') message.info('Số dư đầu kỳ, xem và sửa ở Nghiệp vụ → Nhập số dư ban đầu.');
      else if (target.kind === 'netting') message.info('Chứng từ bù trừ công nợ, xem lại ở Bán hàng hoặc Mua hàng → Bù trừ công nợ.');
      else setDoc({ kind: target.kind, id: target.id, cash: target.cash, mode: 'view', formKey: 0 } as OpenDoc);
    },
    [message],
  );
  const closeDoc = () => {
    setDoc(null);
    void report.refetch();
  };
  const navigate = (id: string) => setDoc((d) => d && ({ ...d, id } as OpenDoc));
  const changeStockMode = (mode: IssueFormMode) => setDoc((d) => d && ({ ...d, mode, id: mode === 'create' ? null : d.id } as OpenDoc));

  const actions: ToolbarAction[] = [
    { key: 'params', label: 'Chọn tham số', icon: <SettingOutlined />, onClick: onParams },
    { key: 'reload', label: 'Nạp', icon: <ReloadOutlined />, onClick: () => void report.refetch() },
    ...(data?.kind === 'table'
      ? [
          {
            key: 'export',
            label: 'Xuất excel',
            icon: <FileExcelOutlined />,
            title: 'Xuất báo cáo đang hiện ra file Excel',
            disabled: isEmpty,
            onClick: () =>
              void downloadExcel({
                fileName: def.title,
                title: data.title ?? def.heading ?? def.title,
                subtitle: data.subtitle ?? subtitleOf(def, params),
                ...reportSheet(data, groups, Object.values(filters).some((v) => v.trim())),
              }),
          },
          { key: 'clear-filter', label: 'Bỏ lọc cột', icon: <FilterOutlined />, onClick: () => setFilters({}) },
        ]
      : []),
    { key: 'print', label: 'In', icon: <PrinterOutlined />, disabled: !data || isEmpty, onClick: () => setPrinting(true) },
    { key: 'close', label: 'Đóng', icon: <CloseOutlined />, onClick: onClose },
  ];

  const body = (forPrint: boolean) => {
    if (!data) return null;
    if (data.kind === 'table') {
      return (
        <>
          <header className="report-head">
            <h2>{(data.title ?? def.heading ?? def.title).toUpperCase()}</h2>
            <i>{data.subtitle ?? subtitleOf(def, params)}</i>
            {data.note && <small>{data.note}</small>}
          </header>
          {data.columns.length > 0 && (
            <ReportTable
              columns={data.columns}
              groups={groups}
              totals={data.totals}
              filters={filters}
              onFilter={(key, value) => setFilters((f) => ({ ...f, [key]: value }))}
              onOpen={(row) => row.doc && openDoc(row.doc)}
            />
          )}
          {isEmpty && <Empty description="Không có số liệu theo điều kiện đã chọn" />}
        </>
      );
    }
    const shown = forPrint ? data.sheets.length : SHEET_PREVIEW;
    return (
      <>
        {data.kind === 'paper'
          ? data.sheets.slice(0, shown).map((s) => <PaperSheetView key={s.id} sheet={s} companyName={companyName} onOpen={openDoc} />)
          : data.kind === 'confirmation'
          ? data.sheets.slice(0, shown).map((s) => <ConfirmationSheetView key={s.customer.id} sheet={s} companyName={companyName} from={params.from} to={params.to} />)
          : data.sheets
              .slice(0, shown)
              .map((s) => (
                <NoticeSheetView
                  key={s.customer.id}
                  sheet={s}
                  companyName={companyName}
                  from={params.from}
                  to={params.to}
                  noticeDate={params.noticeDate}
                  ranges={params.ranges}
                  onOpen={openDoc}
                />
              ))}
        {!forPrint && sheetCount > SHEET_PREVIEW && (
          <p className="report-more">
            Đang hiện {SHEET_PREVIEW} trên {sheetCount} trang. Bấm In để lấy đủ.
          </p>
        )}
      </>
    );
  };

  return (
    <div className="page">
      <Toolbar actions={actions} />
      <div className={data && data.kind !== 'table' ? 'report-body report-body-paper' : 'report-body'}>
        {data && data.kind !== 'confirmation' && data.kind !== 'notice' && data.warning && <Alert className="report-warning" type="warning" showIcon message={data.warning} />}
        <Spin spinning={report.isFetching}>
          {showEmptyOnly ? <Empty description="Không có số liệu theo điều kiện đã chọn" /> : body(false)}
        </Spin>
      </div>
      {printing && createPortal(<div className={wide ? 'print-root print-a3' : 'print-root'}>{body(true)}</div>, document.body)}

      <DocViewer doc={doc && isViewed(doc) ? doc : null} onChange={setDoc} onClose={closeDoc} />
      {doc?.kind === 'stockSales' && (
        <SalesIssueFormModal mode={doc.mode} id={doc.id} onNavigate={navigate} onModeChange={changeStockMode} onClose={closeDoc} />
      )}
      {doc?.kind === 'stockReceipt' && <ReceiptFormModal mode={doc.mode} id={doc.id} onNavigate={navigate} onModeChange={changeStockMode} onClose={closeDoc} />}
      {doc?.kind === 'stockIssue' && <IssueFormModal mode={doc.mode} id={doc.id} onNavigate={navigate} onModeChange={changeStockMode} onClose={closeDoc} />}
      {doc?.kind === 'stockTransfer' && <TransferFormModal mode={doc.mode} id={doc.id} onNavigate={navigate} onModeChange={changeStockMode} onClose={closeDoc} />}
      {doc?.kind === 'tool' && <ToolFormModal id={doc.id} onClose={closeDoc} />}
      {doc?.kind === 'salesOrder' && (
        <SalesOrderFormModal
          mode={doc.mode}
          id={doc.id}
          onNavigate={(id) => setDoc((d) => d && { ...d, id })}
          onModeChange={(mode) => setDoc((d) => d && { kind: 'salesOrder', mode, id: mode === 'create' ? null : d.id })}
          onClose={closeDoc}
        />
      )}
      {doc?.kind === 'purchaseOrder' && (
        <PurchaseOrderFormModal
          mode={doc.mode}
          id={doc.id}
          formKey={doc.formKey}
          siblingIds={[]}
          onOpen={(mode, id = null) => setDoc({ kind: 'purchaseOrder', mode, id, formKey: doc.formKey + 1 })}
          onClose={closeDoc}
        />
      )}
      {doc?.kind === 'bankTransfer' && (
        <BankTransferFormModal
          mode={doc.mode}
          id={doc.id}
          onNavigate={navigate}
          onModeChange={(mode) => setDoc((d) => d && ({ ...d, mode, id: mode === 'create' ? null : d.id } as OpenDoc))}
          onClose={closeDoc}
        />
      )}
      {doc?.kind === 'cashVoucher' && (
        <CashVoucherFormModal
          mode={doc.mode}
          id={doc.id}
          kind={doc.cash?.kind ?? (def.side === 'payable' ? 'payment' : 'receipt')}
          method={doc.cash?.method}
          onNavigate={(id) => setDoc((d) => d && { ...d, id })}
          onModeChange={(mode) => setDoc((d) => d && ({ ...d, mode, id: mode === 'create' ? null : d.id } as OpenDoc))}
          onClose={closeDoc}
        />
      )}
    </div>
  );
}
