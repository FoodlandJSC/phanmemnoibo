import { useState, type ReactNode } from 'react';
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColDef } from 'ag-grid-community';
import type { ImportEntity, ImportRequest, ImportResult } from '@foodland/shared';
import { DataGrid } from '@/shared/grid';
import { downloadExcel, readExcel } from '@/shared/lib/excel';
import { Alert, Button, Checkbox, Modal, Spin, useAppApi } from '@/shared/ui';
import { importApi } from './importApi';
import { parseSheet, type ParsedImport } from './parse';
import { IMPORT_SPECS } from './specs';

type IssueRow = { id: string; row: number; code: string; kind: string; message: string };

const COLUMNS: ColDef<IssueRow>[] = [
  { field: 'row', headerName: 'Dòng', width: 90 },
  { field: 'code', headerName: 'Mã', width: 160 },
  { field: 'kind', headerName: 'Loại', width: 100 },
  { field: 'message', headerName: 'Nội dung', flex: 1, minWidth: 320 },
];
const COL_DEF: ColDef = {};

interface Props {
  entity: ImportEntity;
  /** Ô nhập thêm (tồn đầu kỳ: ngày nhập kho, người thực hiện). */
  extra?: ReactNode;
  params?: Pick<ImportRequest, 'performerId' | 'receiptDate' | 'valuesIncludeVat'>;
  /** Còn thiếu thông tin thì chưa kiểm tra file; giá trị là câu nhắc. */
  missing?: string;
  onClose: () => void;
}

const issues = (result: ImportResult): IssueRow[] => [
  ...result.errors.map((e, i) => ({ ...e, id: `e${i}`, kind: 'Lỗi' })),
  ...result.warnings.map((w, i) => ({ ...w, id: `w${i}`, kind: 'Lưu ý' })),
];

/** Chọn file, xem trước kết quả (backend kiểm tra mà không ghi), rồi mới nhập. Dòng lỗi bị bỏ, dòng khác vẫn nhập. */
export function ImportExcelModal({ entity, extra, params, missing, onClose }: Props) {
  const spec = IMPORT_SPECS[entity];
  const { message } = useAppApi();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<(ParsedImport & { name: string; no: number }) | null>(null);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [done, setDone] = useState<ImportResult | null>(null);

  const request = (dryRun: boolean): ImportRequest => ({ rows: file!.rows, updateExisting, dryRun, ...params });
  const preview = useQuery({
    queryKey: ['import-preview', entity, file?.no, updateExisting, params?.performerId, params?.receiptDate, params?.valuesIncludeVat],
    queryFn: () => importApi.run(entity, request(true)),
    enabled: !!file?.rows.length && !missing && !done,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const commit = useMutation({
    mutationFn: () => importApi.run(entity, request(false)),
    onSuccess: async (result) => {
      setDone(result);
      message.success(`Đã thêm ${result.created}, cập nhật ${result.updated} dòng.`);
      await queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'import-preview' });
    },
    onError: (error) => message.error(error instanceof Error ? error.message : 'Không nhập được.'),
  });

  const choose = async (input: HTMLInputElement) => {
    const chosen = input.files?.[0];
    // Cho phép chọn lại đúng file đó sau khi sửa.
    input.value = '';
    if (!chosen) return;
    setDone(null);
    try {
      const parsed = parseSheet((await readExcel(chosen)).rows, spec.fields);
      setFile((previous) => ({ ...parsed, name: chosen.name, no: (previous?.no ?? 0) + 1 }));
    } catch {
      setFile(null);
      message.error('Không đọc được file. Chỉ nhận file .xlsx (file .xls cũ: mở bằng Excel rồi Lưu thành .xlsx).');
    }
  };

  const template = () => void downloadExcel({ fileName: spec.fileName, title: spec.title.replace(/ từ Excel$/, ''), columns: spec.fields.map((x) => ({ header: x.header, width: 150 })), rows: [] });

  const result = done ?? preview.data ?? null;
  const count = preview.data ? preview.data.created + preview.data.updated : 0;
  const rows = result ? issues(result) : [];

  return (
    <Modal
      open
      title={spec.title}
      width={860}
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" disabled={!count || !!done || !!missing || preview.isFetching} loading={commit.isPending} onClick={() => commit.mutate()}>
          Nhập {count && !done ? `${count} dòng` : ''}
        </Button>,
        <Button key="close" onClick={onClose}>
          Đóng
        </Button>,
      ]}
    >
      <p className="transfer-hint">{spec.hint} Tên cột giống file mẫu, file xuất từ phần mềm hoặc từ MISA.</p>
      {extra}
      <div className="transfer-actions">
        <Button icon={<DownloadOutlined />} onClick={template}>
          Tải file mẫu
        </Button>
        <label className="transfer-file">
          <UploadOutlined /> Chọn file...
          <input type="file" accept=".xlsx" onChange={(e) => void choose(e.target)} />
        </label>
        {file && <span className="transfer-name">{file.name}</span>}
        <Checkbox checked={updateExisting} disabled={!!done} onChange={(e) => setUpdateExisting(e.target.checked)}>
          Cập nhật cả mã đã có
        </Checkbox>
      </div>

      {file?.noHeader && <Alert type="error" showIcon message="Không thấy dòng tiêu đề có cột mã. Hãy tải file mẫu để xem tên cột." />}
      {file && !file.noHeader && !file.rows.length && <Alert type="warning" showIcon message="File không có dòng dữ liệu nào." />}
      {file && missing && <Alert type="info" showIcon message={missing} />}
      {preview.isError && <Alert type="error" showIcon message={preview.error instanceof Error ? preview.error.message : 'Không kiểm tra được file.'} />}

      <Spin spinning={preview.isFetching}>
        {result && (
          <Alert
            type={done ? 'success' : result.errors.length ? 'warning' : 'info'}
            showIcon
            message={`${done ? 'Đã' : 'Sẽ'} thêm ${result.created}, cập nhật ${result.updated}, bỏ qua ${result.skipped}; ${result.errors.length} dòng lỗi.`}
            description={
              <>
                {result.newRefs.map((ref) => (
                  <div key={ref.label}>
                    {done ? 'Đã' : 'Sẽ'} tạo {ref.names.length} {ref.label.toLocaleLowerCase('vi')}: {ref.names.slice(0, 12).join(', ')}
                    {ref.names.length > 12 ? '...' : ''}
                  </div>
                ))}
                {!!file?.ignored.length && <div>Cột không dùng: {file.ignored.join(', ')}.</div>}
              </>
            }
          />
        )}
        {rows.length > 0 && (
          <div className="transfer-grid">
            <DataGrid<IssueRow> rowData={rows} columnDefs={COLUMNS} defaultColDef={COL_DEF} getRowId={(p) => p.data.id} />
          </div>
        )}
      </Spin>
    </Modal>
  );
}
