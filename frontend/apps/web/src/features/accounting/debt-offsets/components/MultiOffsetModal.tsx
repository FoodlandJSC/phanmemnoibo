import { useMemo, useState } from 'react';
import type { Dayjs } from 'dayjs';
import {
  debtDocTypeLabel,
  type DebtKind,
  type OffsetPartnerRow,
  type OffsetPreview,
} from '@foodland/shared';
import { useGroupNames } from '@/features/catalog/partner-groups';
import dayjs from '@/shared/lib/dayjs';
import { fmtDate, fmtNumber, ISO_DATE } from '@/shared/lib/format';
import { Button, DatePicker, Modal, Select, Table, useAppApi, withAccess } from '@/shared/ui';
import { useCommitOffset, useOffsetPartners, usePreviewOffset } from '../hooks/useOffsets';

const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;

/**
 * Đối trừ chứng từ nhiều đối tượng, hai bước như MISA: 1. chọn các đối tượng cần đối trừ, 2. xem kết quả rồi
 * "Hoàn thành". Mỗi đối tượng tự đối trừ chứng từ cũ trước, đến khi hết phía nhỏ hơn `[GIẢ ĐỊNH]`.
 */
function MultiOffsetModalView({ kind, onClose }: { kind: DebtKind; onClose: () => void }) {
  const { message } = useAppApi();
  const receivable = kind === 'receivable';
  const groupNames = useGroupNames();
  const preview = usePreviewOffset(kind);
  const commit = useCommitOffset(kind);

  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [asOf, setAsOf] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [results, setResults] = useState<OffsetPreview[] | null>(null);
  const [detail, setDetail] = useState<OffsetPreview | null>(null);
  const partners = useOffsetPartners(kind, asOf);

  const rows = partners.data ?? [];
  const columns = useMemo(
    () => [
      {
        title: receivable ? 'Mã khách hàng' : 'Mã nhà cung cấp',
        width: 130,
        render: (_: unknown, r: OffsetPartnerRow) => r.code,
      },
      {
        title: receivable ? 'Tên khách hàng' : 'Tên nhà cung cấp',
        width: 240,
        ellipsis: true,
        render: (_: unknown, r: OffsetPartnerRow) => r.name,
      },
      {
        title: receivable ? 'Nhóm khách hàng' : 'Nhóm nhà cung cấp',
        width: 190,
        ellipsis: true,
        render: (_: unknown, r: OffsetPartnerRow) => groupNames(r.groupCodes),
      },
      { title: 'Mã số thuế', width: 120, render: (_: unknown, r: OffsetPartnerRow) => r.taxCode },
      {
        title: 'Địa chỉ',
        width: 260,
        ellipsis: true,
        render: (_: unknown, r: OffsetPartnerRow) => r.address,
      },
      {
        title: 'Số thanh toán chưa đối trừ',
        width: 170,
        align: 'right' as const,
        render: (_: unknown, r: OffsetPartnerRow) => num(r.paymentTotal),
      },
      {
        title: 'Số công nợ chưa đối trừ',
        width: 170,
        align: 'right' as const,
        render: (_: unknown, r: OffsetPartnerRow) => num(r.debtTotal),
      },
    ],
    [groupNames, receivable],
  );

  const run = async () => {
    if (!selected.length) {
      message.error(receivable ? 'Chọn khách hàng cần đối trừ.' : 'Chọn nhà cung cấp cần đối trừ.');
      return;
    }
    setResults(await preview.mutateAsync({ partnerIds: selected, date: date.format(ISO_DATE) }));
  };
  const finish = async () => {
    if (!results) return;
    const count = await commit.mutateAsync({ date: date.format(ISO_DATE), previews: results });
    message.success(
      `Đã đối trừ chứng từ cho ${count} ${receivable ? 'khách hàng' : 'nhà cung cấp'}.`,
    );
    onClose();
  };

  const account = receivable ? '131' : '331';
  const stepTwo = results !== null;
  const resultColumns = [
    {
      title: receivable ? 'Mã khách hàng' : 'Mã nhà cung cấp',
      width: 130,
      render: (_: unknown, r: OffsetPreview) => r.code,
    },
    {
      title: receivable ? 'Tên khách hàng' : 'Tên nhà cung cấp',
      width: 260,
      ellipsis: true,
      render: (_: unknown, r: OffsetPreview) => r.name,
    },
    {
      title: 'Chứng từ thanh toán',
      children: [
        {
          title: 'Số chưa đối trừ',
          width: 140,
          align: 'right' as const,
          render: (_: unknown, r: OffsetPreview) => num(r.paymentBefore),
        },
        {
          title: 'Số đối trừ',
          width: 140,
          align: 'right' as const,
          render: (_: unknown, r: OffsetPreview) => num(r.paymentOffset),
        },
      ],
    },
    {
      title: 'Chứng từ công nợ',
      children: [
        {
          title: 'Số chưa đối trừ',
          width: 140,
          align: 'right' as const,
          render: (_: unknown, r: OffsetPreview) => num(r.debtBefore),
        },
        {
          title: 'Số đối trừ',
          width: 140,
          align: 'right' as const,
          render: (_: unknown, r: OffsetPreview) => num(r.debtOffset),
        },
      ],
    },
    {
      title: '',
      width: 120,
      render: (_: unknown, r: OffsetPreview) => <a onClick={() => setDetail(r)}>Xem chi tiết</a>,
    },
  ];

  return (
    <Modal
      open
      title="Đối trừ chứng từ nhiều đối tượng"
      width="min(1180px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button
          key="help"
          onClick={() =>
            message.info(
              'Chọn các đối tượng, bấm "Thực hiện" để xem kết quả đối trừ rồi "Hoàn thành".',
            )
          }
        >
          Giúp
        </Button>,
        <Button key="back" disabled={!stepTwo} onClick={() => setResults(null)}>
          Quay lại
        </Button>,
        stepTwo ? (
          <Button
            key="done"
            type="primary"
            loading={commit.isPending}
            onClick={() => void finish()}
          >
            Hoàn thành
          </Button>
        ) : (
          <Button key="run" type="primary" loading={preview.isPending} onClick={() => void run()}>
            Thực hiện
          </Button>
        ),
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <h3 className="offset-step">
        {stepTwo
          ? '2. Kết quả đối trừ'
          : `1. Chọn ${receivable ? 'khách hàng' : 'nhà cung cấp'} cần đối trừ`}
      </h3>
      <div className="offset-head">
        <label>{receivable ? 'Tài khoản phải thu' : 'Tài khoản phải trả'}</label>
        <Select
          value={account}
          options={[{ value: account, label: account }]}
          disabled={stepTwo}
          style={{ width: 110 }}
        />
        <label>Ngày đối trừ</label>
        <DatePicker
          allowClear={false}
          format="DD/MM/YYYY"
          value={date}
          disabled={stepTwo}
          onChange={(d) => d && setDate(d)}
          style={{ width: 140 }}
        />
        <label>Loại tiền</label>
        <Select
          value="VND"
          options={[{ value: 'VND', label: 'VND' }]}
          disabled={stepTwo}
          style={{ width: 110 }}
        />
        {!stepTwo && (
          <Button
            type="primary"
            loading={partners.isFetching}
            onClick={() => {
              setSelected([]);
              const next = date.format(ISO_DATE);
              if (next === asOf) void partners.refetch();
              setAsOf(next);
            }}
          >
            Lấy dữ liệu
          </Button>
        )}
      </div>
      {stepTwo ? (
        <>
          <Table<OffsetPreview>
            size="small"
            bordered
            pagination={false}
            rowKey="partnerId"
            dataSource={results}
            columns={resultColumns}
            scroll={{ x: 1000, y: 320 }}
            locale={{ emptyText: 'Không có chứng từ nào để đối trừ.' }}
          />
          <div className="settle-totals">
            <span>Số dòng = {results.length}</span>
            <span>
              Số đối trừ: <b>{fmtNumber(results.reduce((s, r) => s + r.paymentOffset, 0))}</b>
            </span>
          </div>
        </>
      ) : (
        <>
          <Table<OffsetPartnerRow>
            size="small"
            pagination={false}
            rowKey="partnerId"
            loading={partners.isFetching}
            dataSource={rows}
            columns={columns}
            scroll={{ x: 1300, y: 340 }}
            locale={{
              emptyText: asOf
                ? 'Không có đối tượng nào vừa có thanh toán chưa đối trừ vừa còn công nợ.'
                : 'Bấm "Lấy dữ liệu".',
            }}
            rowSelection={{
              selectedRowKeys: selected,
              onChange: (keys) => setSelected(keys as string[]),
            }}
          />
          <div className="settle-totals">
            <span>Số dòng = {rows.length}</span>
            <span>
              Số thanh toán chưa đối trừ:{' '}
              <b>{fmtNumber(rows.reduce((s, r) => s + r.paymentTotal, 0))}</b>
            </span>
            <span>
              Số công nợ chưa đối trừ: <b>{fmtNumber(rows.reduce((s, r) => s + r.debtTotal, 0))}</b>
            </span>
          </div>
        </>
      )}
      <Modal
        open={detail !== null}
        title={`Chi tiết đối trừ - ${detail?.name ?? ''}`}
        width={820}
        footer={null}
        onCancel={() => setDetail(null)}
      >
        <Table
          size="small"
          pagination={false}
          rowKey="id"
          dataSource={detail?.pairs ?? []}
          columns={[
            {
              title: 'Chứng từ thanh toán',
              render: (_: unknown, l) =>
                `${l.paymentNo} (${fmtDate(l.paymentDate)}) - ${debtDocTypeLabel({ docKind: l.paymentKind }, kind)}`,
            },
            {
              title: 'Chứng từ công nợ',
              render: (_: unknown, l) =>
                `${l.debtNo} (${fmtDate(l.debtDate)})${l.invoiceNo ? ` - HĐ ${l.invoiceNo}` : ''}`,
            },
            {
              title: 'Số đối trừ',
              width: 120,
              align: 'right' as const,
              render: (_: unknown, l) => num(l.amount),
            },
          ]}
        />
      </Modal>
    </Modal>
  );
}

export const MultiOffsetModal = withAccess(
  (props: { kind: DebtKind }) => [props.kind === 'receivable' ? 'receivables' : 'payables'],
  MultiOffsetModalView,
);
