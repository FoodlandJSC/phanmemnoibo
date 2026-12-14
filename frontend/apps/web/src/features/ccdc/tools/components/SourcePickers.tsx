import { useState } from 'react';
import { TOOL_SOURCE_KIND_LABEL, type ToolSourceKind, type ToolSourceLine, type ToolSourceVoucher } from '@foodland/shared';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { getPeriodRange, type PeriodKey } from '@/shared/lib/period';
import { Button, Checkbox, Modal, PeriodFilterBar, Select, Table, useAppApi, type PeriodValue } from '@/shared/ui';
import { useToolSourceLines, useToolSourceVouchers } from '../hooks/useTools';

const periodOf = (period: PeriodKey): PeriodValue => {
  const [from, to] = getPeriodRange(period);
  return { period, from, to };
};
const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;
const range = (value: PeriodValue) => ({ from: value.from.format(ISO_DATE), to: value.to.format(ISO_DATE) });

/** Gộp các dòng cùng mã hàng và ĐVT: cộng số lượng, thành tiền; đơn giá bình quân; giữ các dòng gốc ở `parts`. */
function mergeSameItems(lines: ToolSourceLine[]): ToolSourceLine[] {
  const groups = new Map<string, ToolSourceLine[]>();
  for (const line of lines) groups.set(`${line.itemCode}|${line.unit}`, [...(groups.get(`${line.itemCode}|${line.unit}`) ?? []), line]);
  return [...groups.values()].map((own) => {
    if (own.length === 1) return own[0]!;
    const quantity = own.reduce((s, l) => s + l.quantity, 0);
    const amount = own.reduce((s, l) => s + l.amount, 0);
    return { ...own[0]!, id: own.map((l) => l.id).join('+'), voucherNo: [...new Set(own.map((l) => l.voucherNo))].join(', '), quantity, amount, unitPrice: quantity > 0 ? Math.round(amount / quantity) : 0, parts: own };
  });
}

/** "Chọn từ chứng từ xuất kho/ mua hàng": chọn dòng hàng làm CCDC. */
export function SourceLinesModal({ onPick, onClose, allowMerge = false }: { onPick: (lines: ToolSourceLine[]) => void; onClose: () => void; allowMerge?: boolean }) {
  const { message } = useAppApi();
  const [kind, setKind] = useState<ToolSourceKind>('otherIssue');
  const [period, setPeriod] = useState<PeriodValue>(() => periodOf('thisMonth'));
  const [applied, setApplied] = useState(() => ({ kind: 'otherIssue' as ToolSourceKind, ...range(periodOf('thisMonth')) }));
  const [picked, setPicked] = useState<string[]>([]);
  const [merge, setMerge] = useState(true);
  const data = useToolSourceLines(applied.kind, applied.from, applied.to);
  const rows = data.data ?? [];

  const confirm = () => {
    const chosen = rows.filter((r) => picked.includes(r.id));
    if (chosen.length === 0) {
      message.error('Chưa chọn dòng nào.');
      return;
    }
    onPick(allowMerge && merge ? mergeSameItems(chosen) : chosen);
    onClose();
  };

  return (
    <Modal
      open
      title="Chọn từ chứng từ xuất kho/ mua hàng"
      width="min(1180px, 96vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        allowMerge ? (
          <Checkbox key="merge" checked={merge} onChange={(e) => setMerge(e.target.checked)} style={{ float: 'left' }}>
            Cộng gộp các mặt hàng giống nhau
          </Checkbox>
        ) : null,
        <Button key="ok" type="primary" onClick={confirm}>
          Chọn
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <PeriodFilterBar value={period} onChange={setPeriod} loading={data.isFetching} onFetch={() => setApplied({ kind, ...range(period) })}>
        <label>Loại</label>
        <Select
          size="small"
          style={{ width: 210 }}
          value={kind}
          onChange={setKind}
          options={(Object.keys(TOOL_SOURCE_KIND_LABEL) as ToolSourceKind[]).map((k) => ({ value: k, label: TOOL_SOURCE_KIND_LABEL[k] }))}
        />
      </PeriodFilterBar>
      <Table<ToolSourceLine>
        size="small"
        pagination={false}
        rowKey="id"
        loading={data.isFetching}
        dataSource={rows}
        scroll={{ x: 1400, y: 320 }}
        rowSelection={{ selectedRowKeys: picked, onChange: (keys) => setPicked(keys as string[]) }}
        locale={{
          emptyText: applied.kind === 'otherIssue' ? 'Chưa có phiếu xuất kho khác (form phiếu xuất kho khác chưa làm).' : 'Không có dòng mua không qua kho trong kỳ.',
        }}
        columns={[
          { title: 'Mã hàng', width: 120, render: (_, r) => r.itemCode },
          { title: 'Tên hàng', width: 240, render: (_, r) => r.itemName },
          { title: 'Ngày hạch toán', width: 120, render: (_, r) => fmtDate(r.postingDate) },
          { title: 'Ngày chứng từ', width: 120, render: (_, r) => fmtDate(r.voucherDate) },
          { title: 'Số chứng từ', width: 120, render: (_, r) => r.voucherNo },
          { title: 'TK Nợ', width: 80, render: (_, r) => r.debitAccount },
          { title: 'TK Có', width: 80, render: (_, r) => r.creditAccount },
          { title: 'ĐVT', width: 80, render: (_, r) => r.unit },
          { title: 'Số lượng', width: 100, align: 'right', render: (_, r) => num(r.quantity) },
          { title: 'Đơn giá', width: 120, align: 'right', render: (_, r) => num(r.unitPrice) },
          { title: 'Thành tiền', width: 130, align: 'right', render: (_, r) => num(r.amount) },
        ]}
      />
    </Modal>
  );
}

/** "Chọn từ chứng từ ghi giảm TSCĐ": chưa có phân hệ Tài sản cố định nên lưới trống. */
export function DecreasedAssetsModal({ onClose }: { onClose: () => void }) {
  const [period, setPeriod] = useState<PeriodValue>(() => periodOf('thisMonth'));
  return (
    <Modal
      open
      title="Chọn từ chứng từ ghi giảm TSCĐ"
      width="min(1100px, 96vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button key="ok" type="primary" disabled>
          Chọn
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <PeriodFilterBar value={period} onChange={setPeriod} onFetch={() => undefined} />
      <Table
        size="small"
        pagination={false}
        rowKey="id"
        dataSource={[] as { id: string }[]}
        locale={{ emptyText: 'Chưa có phân hệ Tài sản cố định nên chưa có chứng từ ghi giảm.' }}
        columns={['Mã tài sản', 'Tên tài sản', 'Ngày hạch toán', 'Ngày chứng từ', 'Số chứng từ', 'Giá trị còn lại', 'TK xử lý giá trị còn lại'].map((title) => ({ title, key: title }))}
      />
    </Modal>
  );
}

/** "Chọn chứng từ" nguồn gốc hình thành. */
export function SourceVouchersModal({ onPick, onClose }: { onPick: (rows: ToolSourceVoucher[]) => void; onClose: () => void }) {
  const { message } = useAppApi();
  const [type, setType] = useState('');
  const [period, setPeriod] = useState<PeriodValue>(() => periodOf('monthToDate'));
  const [applied, setApplied] = useState(() => range(periodOf('monthToDate')));
  const [picked, setPicked] = useState<string[]>([]);
  const data = useToolSourceVouchers(applied.from, applied.to);
  const all = data.data ?? [];
  const rows = type ? all.filter((r) => r.typeName === type) : all;

  const confirm = () => {
    const chosen = rows.filter((r) => picked.includes(r.id));
    if (chosen.length === 0) {
      message.error('Chưa chọn chứng từ nào.');
      return;
    }
    onPick(chosen);
    onClose();
  };

  return (
    <Modal
      open
      title="Chọn chứng từ"
      width="min(1100px, 96vw)"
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
      <PeriodFilterBar value={period} onChange={setPeriod} loading={data.isFetching} onFetch={() => setApplied(range(period))}>
        <label>Loại chứng từ</label>
        <Select
          size="small"
          style={{ width: 230 }}
          value={type}
          onChange={setType}
          options={[{ value: '', label: 'Tất cả' }, ...[...new Set(all.map((r) => r.typeName))].map((name) => ({ value: name, label: name }))]}
        />
      </PeriodFilterBar>
      <Table<ToolSourceVoucher>
        size="small"
        pagination={false}
        rowKey="id"
        loading={data.isFetching}
        dataSource={rows}
        scroll={{ y: 320 }}
        rowSelection={{ selectedRowKeys: picked, onChange: (keys) => setPicked(keys as string[]) }}
        columns={[
          { title: 'Ngày hạch toán', width: 120, render: (_, r) => fmtDate(r.postingDate) },
          { title: 'Ngày chứng từ', width: 120, render: (_, r) => fmtDate(r.voucherDate) },
          { title: 'Số chứng từ', width: 120, render: (_, r) => r.voucherNo },
          { title: 'Diễn giải', render: (_, r) => r.description },
          { title: 'TK Nợ', width: 80, render: (_, r) => r.debitAccount },
          { title: 'TK Có', width: 80, render: (_, r) => r.creditAccount },
          { title: 'Số tiền', width: 130, align: 'right', render: (_, r) => num(r.amount) },
        ]}
      />
    </Modal>
  );
}
