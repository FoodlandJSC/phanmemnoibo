import { useMemo, useState } from 'react';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import type { ColDef } from 'ag-grid-community';
import type { Account, OpeningDebtIssue, OpeningStockIssue } from '@foodland/shared';
import { useAccounts } from '@/features/catalog/accounts';
import { DataGrid } from '@/shared/grid';
import { downloadCsv } from '@/shared/lib/download';
import { fmtNumber } from '@/shared/lib/format';
import { Alert, Button, Modal, Tabs, useAppApi } from '@/shared/ui';
import {
  applyLines,
  currentLines,
  lineKey,
  parseFile,
  previousYearOf,
  REF_TITLE,
  scopeNoun,
  templateHeader,
  toCsv,
  type ApplyResult,
  type BalanceLine,
  type BalanceScope,
} from '../config/transfer';
import { useOpeningCheck, useOpeningMutation, useOpeningOverview } from '../hooks/useOpening';

const FILL_COL_DEF: ColDef = { sortable: false, filter: false, floatingFilter: false };
const money = { type: 'rightAligned', valueFormatter: (p: { value?: number }) => fmtNumber(p.value ?? 0) } as const;

/** Tài khoản kèm cờ "có tài khoản con" để biết tài khoản nào nhập được. */
function useAccountFlags() {
  const accounts = useAccounts();
  return useMemo(() => {
    const list: Account[] = accounts.data ?? [];
    const parents = new Set(list.map((a) => a.parentId));
    return list.map((a) => ({ code: a.code, hasChildren: parents.has(a.id), trackObject: a.trackObject, trackBankAccount: a.trackBankAccount, objectKind: a.objectKind, nature: a.nature }));
  }, [accounts.data]);
}

function Result({ result }: { result: ApplyResult }) {
  return (
    <Alert
      type={result.problems.length ? 'warning' : 'success'}
      showIcon
      message={`Đã cập nhật ${result.applied} dòng${result.problems.length ? `, bỏ qua ${result.problems.length} dòng` : ''}.`}
      description={result.problems.length ? <ul className="transfer-list">{result.problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}{result.problems.length > 8 && <li>... và {result.problems.length - 8} dòng khác.</li>}</ul> : undefined}
    />
  );
}

type PreviewRow = { id: string; accountNo: string; ref: string; debit: number; credit: number; oldDebit?: number; oldCredit?: number };

function previewColumns(scope: BalanceScope, withOld: boolean): ColDef<PreviewRow>[] {
  return [
    { field: 'accountNo', headerName: 'Số tài khoản', width: 120 },
    ...(scope === 'accounts' ? [] : [{ field: 'ref', headerName: REF_TITLE[scope], width: 170 } satisfies ColDef<PreviewRow>]),
    ...(withOld ? [{ field: 'oldDebit', headerName: 'Dư Nợ hiện tại', width: 140, ...money } satisfies ColDef<PreviewRow>, { field: 'oldCredit', headerName: 'Dư Có hiện tại', width: 140, ...money } satisfies ColDef<PreviewRow>] : []),
    { field: 'debit', headerName: withOld ? 'Dư Nợ năm trước' : 'Dư Nợ', width: 150, ...money },
    { field: 'credit', headerName: withOld ? 'Dư Có năm trước' : 'Dư Có', width: 150, ...money },
  ];
}

/** "Nhập khẩu từ Excel": chọn file CSV theo mẫu (lưu bảng tính Excel dạng CSV), xem lại rồi ghi đè số dư. */
export function ImportModal({ scope, onClose }: { scope: BalanceScope; onClose: () => void }) {
  const { message } = useAppApi();
  const overview = useOpeningOverview();
  const accounts = useAccountFlags();
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<{ lines: BalanceLine[]; errors: string[] } | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const run = useOpeningMutation((lines: BalanceLine[]) => applyLines(scope, lines, accounts));

  const rows = useMemo<PreviewRow[]>(() => (parsed?.lines ?? []).map((l) => ({ ...l, id: lineKey(l) })), [parsed]);
  const columns = useMemo(() => previewColumns(scope, false), [scope]);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setResult(null);
    setFileName(file.name);
    setParsed(parseFile(scope, await file.text()));
  };
  const template = () => {
    const sample = currentLines(scope, overview.data);
    downloadCsv(`mau-nhap-so-du-${scope}`, toCsv(scope, sample.length ? sample : []));
  };
  const submit = async () => {
    if (!parsed?.lines.length) return;
    try {
      const done = await run.mutateAsync(parsed.lines);
      setResult(done);
      if (!done.problems.length) message.success(`Đã nhập khẩu ${done.applied} dòng số dư.`);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không nhập khẩu được.');
    }
  };

  return (
    <Modal
      open
      title={`Nhập khẩu số dư ${scopeNoun(scope)} từ Excel`}
      width={760}
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" disabled={!parsed?.lines.length || result !== null} loading={run.isPending} onClick={() => void submit()}>
          Nhập khẩu
        </Button>,
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <p className="transfer-hint">
        Cột của file: <b>{templateHeader(scope).join(' | ')}</b>. Dùng file CSV (trong Excel: Lưu thành → CSV). Dòng trùng số tài khoản
        {scope === 'accounts' ? '' : ' và mã'} với số dư đang có sẽ được ghi đè.
      </p>
      <div className="transfer-actions">
        <Button icon={<DownloadOutlined />} onClick={template}>
          Tải file mẫu (số dư hiện có)
        </Button>
        <label className="transfer-file">
          <UploadOutlined /> Chọn file...
          <input type="file" accept=".csv,.txt,text/csv" onChange={(e) => void choose(e.target.files?.[0])} />
        </label>
        {fileName && <span className="transfer-name">{fileName}</span>}
      </div>
      {parsed && parsed.errors.length > 0 && (
        <Alert type="warning" showIcon message={`${parsed.errors.length} dòng có vấn đề`} description={<ul className="transfer-list">{parsed.errors.slice(0, 6).map((e) => <li key={e}>{e}</li>)}</ul>} />
      )}
      {parsed && (
        <div className="transfer-grid">
          <DataGrid<PreviewRow> rowData={rows} columnDefs={columns} defaultColDef={FILL_COL_DEF} getRowId={(p) => p.data.id} />
        </div>
      )}
      {result && <Result result={result} />}
    </Modal>
  );
}

/** "Cập nhật từ DL năm trước": lấy số cuối kỳ năm trước (mô phỏng) làm số dư đầu kỳ, xem chênh lệch rồi ghi đè. */
export function CarryModal({ scope, onClose }: { scope: BalanceScope; onClose: () => void }) {
  const { message } = useAppApi();
  const overview = useOpeningOverview();
  const accounts = useAccountFlags();
  const [result, setResult] = useState<ApplyResult | null>(null);
  const run = useOpeningMutation((lines: BalanceLine[]) => applyLines(scope, lines, accounts));

  const changed = useMemo(
    () =>
      currentLines(scope, overview.data)
        .map((now) => ({ now, before: previousYearOf(now) }))
        .filter(({ now, before }) => now.debit !== before.debit || now.credit !== before.credit),
    [scope, overview.data],
  );
  const rows = useMemo<PreviewRow[]>(
    () => changed.map(({ now, before }) => ({ id: lineKey(now), accountNo: now.accountNo, ref: now.ref, debit: before.debit, credit: before.credit, oldDebit: now.debit, oldCredit: now.credit })),
    [changed],
  );
  const columns = useMemo(() => previewColumns(scope, true), [scope]);

  const submit = async () => {
    try {
      const done = await run.mutateAsync(changed.map((c) => c.before));
      setResult(done);
      if (!done.problems.length) message.success(`Đã cập nhật ${done.applied} dòng từ dữ liệu năm trước.`);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không cập nhật được.');
    }
  };

  return (
    <Modal
      open
      title={`Cập nhật số dư ${scopeNoun(scope)} từ dữ liệu năm trước`}
      width={820}
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" disabled={rows.length === 0 || result !== null} loading={run.isPending} onClick={() => void submit()}>
          Cập nhật
        </Button>,
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <Alert
        type="info"
        showIcon
        message="Dữ liệu năm trước là dữ liệu mô phỏng"
        description="Chưa có dữ liệu năm trước thật, nên số cuối kỳ năm trước được tạo từ số dư đang có (điều chỉnh nhẹ). Khi có backend, hộp này lấy số cuối kỳ năm trước của kỳ kế toán liền trước."
      />
      <p className="transfer-hint">{rows.length ? `${rows.length} dòng khác số dư đầu kỳ hiện tại. Bấm Cập nhật để ghi đè.` : overview.isLoading ? 'Đang tải...' : 'Chưa có số dư nào để cập nhật, hoặc số dư đã khớp dữ liệu năm trước.'}</p>
      <div className="transfer-grid">
        <DataGrid<PreviewRow> rowData={rows} columnDefs={columns} defaultColDef={FILL_COL_DEF} getRowId={(p) => p.data.id} />
      </div>
      {result && <Result result={result} />}
    </Modal>
  );
}

const debtColumns: ColDef<OpeningDebtIssue & { id: string }>[] = [
  { field: 'accountNo', headerName: 'Số tài khoản', width: 120 },
  { field: 'code', headerName: 'Mã đối tượng', width: 150 },
  { field: 'name', headerName: 'Tên đối tượng', flex: 1, minWidth: 200 },
  { field: 'balance', headerName: 'Số dư', width: 140, ...money },
  { field: 'invoiceTotal', headerName: 'Tổng hóa đơn', width: 140, ...money },
  { field: 'reason', headerName: 'Vấn đề', width: 260 },
];
const stockColumns: ColDef<OpeningStockIssue & { id: string; diff: number }>[] = [
  { field: 'accountNo', headerName: 'Tài khoản kho', width: 150 },
  { field: 'ledger', headerName: 'Số dư Nợ ở tab Số dư tài khoản', flex: 1, minWidth: 240, ...money },
  { field: 'stock', headerName: 'Giá trị tồn kho đầu kỳ', width: 200, ...money },
  { field: 'diff', headerName: 'Chênh lệch', width: 150, ...money },
];

/** "Kiểm tra công nợ HĐ, tồn kho VTHH": liệt kê chỗ số dư đầu kỳ chưa khớp chi tiết hóa đơn hoặc tồn kho. */
export function CheckModal({ onClose }: { onClose: () => void }) {
  const check = useOpeningCheck();
  const debts = useMemo(() => (check.data?.debts ?? []).map((d) => ({ ...d, id: `${d.accountNo}|${d.code}` })), [check.data]);
  const stock = useMemo(() => (check.data?.stock ?? []).map((s) => ({ ...s, id: s.accountNo, diff: s.ledger - s.stock })), [check.data]);
  const empty = (text: string) => <p className="transfer-hint">{check.isLoading ? 'Đang kiểm tra...' : text}</p>;
  return (
    <Modal open title="Kiểm tra công nợ hóa đơn, tồn kho VTHH" width={1000} maskClosable={false} onCancel={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <Tabs
        size="small"
        items={[
          {
            key: 'debts',
            label: `Công nợ theo hóa đơn (${debts.length})`,
            children: debts.length ? (
              <div className="transfer-grid">
                <DataGrid rowData={debts} columnDefs={debtColumns} defaultColDef={FILL_COL_DEF} getRowId={(p) => p.data.id} />
              </div>
            ) : (
              empty('Công nợ khách hàng, nhà cung cấp khớp chi tiết hóa đơn.')
            ),
          },
          {
            key: 'stock',
            label: `Tồn kho VTHH (${stock.length})`,
            children: stock.length ? (
              <div className="transfer-grid">
                <DataGrid rowData={stock} columnDefs={stockColumns} defaultColDef={FILL_COL_DEF} getRowId={(p) => p.data.id} />
              </div>
            ) : (
              empty('Giá trị tồn kho đầu kỳ khớp số dư các tài khoản kho.')
            ),
          },
        ]}
      />
    </Modal>
  );
}
