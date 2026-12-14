import { useState } from 'react';
import { debtDocTypeLabel, type DebtKind } from '@foodland/shared';
import { customerLookupColumns, useCustomers } from '@/features/catalog/customers';
import { supplierLookupColumns, useSuppliers } from '@/features/catalog/suppliers';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { Button, LookupSelect, Modal, Select, Table, useAppApi, withAccess } from '@/shared/ui';
import { useOffsetLines, useRemoveOffset } from '../hooks/useOffsets';

const getId = (o: { id: string }) => o.id;
const getCode = (o: { code: string }) => o.code;
const num = (value: number) => <span style={{ float: 'right' }}>{fmtNumber(value)}</span>;

/** Bỏ đối trừ: chọn đối tượng, lấy các cặp đã đối trừ, tích cặp cần bỏ. Nợ hóa đơn và số chưa đối trừ trả lại như cũ. */
function UnoffsetModalView({ kind, onClose }: { kind: DebtKind; onClose: () => void }) {
  const { message } = useAppApi();
  const receivable = kind === 'receivable';
  const customers = useCustomers();
  const suppliers = useSuppliers();
  const remove = useRemoveOffset(kind);
  const partners = (receivable ? customers.data : suppliers.data) ?? [];

  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [fetched, setFetched] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const lines = useOffsetLines(kind, fetched);
  const rows = lines.data ?? [];
  const partner = partners.find((p) => p.id === fetched);

  const confirm = async () => {
    if (!selected.length) {
      message.error('Chọn các dòng cần bỏ đối trừ.');
      return;
    }
    const count = await remove.mutateAsync(selected);
    message.success(`Đã bỏ đối trừ ${count} dòng.`);
    setSelected([]);
    void lines.refetch();
  };

  return (
    <Modal
      open
      title={partner ? `Bỏ đối trừ - ${partner.name}` : 'Bỏ đối trừ'}
      width="min(1180px, 97vw)"
      maskClosable={false}
      onCancel={onClose}
      footer={[
        <Button
          key="help"
          onClick={() =>
            message.info(
              'Chọn các dòng đã đối trừ rồi bấm "Bỏ đối trừ" để trả công nợ về như trước.',
            )
          }
        >
          Giúp
        </Button>,
        <Button key="ok" type="primary" loading={remove.isPending} onClick={() => void confirm()}>
          Bỏ đối trừ
        </Button>,
        <Button key="cancel" onClick={onClose}>
          Hủy bỏ
        </Button>,
      ]}
    >
      <fieldset className="offset-box">
        <legend>Thông tin chung</legend>
        <div className="offset-head">
          <label>{receivable ? 'Tài khoản phải thu' : 'Tài khoản phải trả'}</label>
          <Select
            value={receivable ? '131' : '331'}
            options={[{ value: receivable ? '131' : '331', label: receivable ? '131' : '331' }]}
            style={{ width: 110 }}
          />
          <label htmlFor="unoffset-partner">{receivable ? 'Khách hàng' : 'Nhà cung cấp'}</label>
          <span style={{ display: 'inline-block', width: 280 }}>
            <LookupSelect
              id="unoffset-partner"
              rows={partners}
              columns={receivable ? customerLookupColumns : supplierLookupColumns}
              getValue={getId}
              getLabel={getCode}
              value={partnerId}
              onChange={(id) => {
                setPartnerId(id);
                setFetched(null);
                setSelected([]);
              }}
            />
          </span>
          <label>Loại tiền</label>
          <Select value="VND" options={[{ value: 'VND', label: 'VND' }]} style={{ width: 110 }} />
          <Button
            type="primary"
            loading={lines.isFetching}
            onClick={() => {
              if (!partnerId) message.error(receivable ? 'Chọn khách hàng.' : 'Chọn nhà cung cấp.');
              else {
                setSelected([]);
                if (partnerId === fetched) void lines.refetch();
                setFetched(partnerId);
              }
            }}
          >
            Lấy dữ liệu
          </Button>
        </div>
      </fieldset>
      <fieldset className="offset-box">
        <legend>Thông tin đối trừ</legend>
        <Table
          size="small"
          bordered
          pagination={false}
          rowKey="id"
          loading={lines.isFetching}
          dataSource={rows}
          scroll={{ x: 1150, y: 360 }}
          locale={{
            emptyText: fetched
              ? 'Đối tượng này chưa có chứng từ nào được đối trừ.'
              : 'Chọn đối tượng rồi bấm "Lấy dữ liệu".',
          }}
          rowSelection={{
            selectedRowKeys: selected,
            onChange: (keys) => setSelected(keys as string[]),
          }}
          columns={[
            {
              title: 'Chứng từ thanh toán',
              children: [
                {
                  title: 'Loại chứng từ',
                  width: 190,
                  ellipsis: true,
                  render: (_: unknown, l) => debtDocTypeLabel({ docKind: l.paymentKind }, kind),
                },
                {
                  title: 'Ngày chứng từ',
                  width: 110,
                  render: (_: unknown, l) => fmtDate(l.paymentDate),
                },
                { title: 'Số chứng từ', width: 110, render: (_: unknown, l) => l.paymentNo },
                {
                  title: 'Số đối trừ',
                  width: 120,
                  align: 'right' as const,
                  render: (_: unknown, l) => num(l.amount),
                },
              ],
            },
            {
              title: 'Chứng từ công nợ',
              children: [
                {
                  title: 'Loại chứng từ',
                  width: 190,
                  ellipsis: true,
                  render: (_: unknown, l) => debtDocTypeLabel({ docKind: l.debtKind }, kind),
                },
                {
                  title: 'Ngày chứng từ',
                  width: 110,
                  render: (_: unknown, l) => fmtDate(l.debtDate),
                },
                { title: 'Số chứng từ', width: 110, render: (_: unknown, l) => l.debtNo },
                { title: 'Số hóa đơn', width: 110, render: (_: unknown, l) => l.invoiceNo },
                {
                  title: 'Số đối trừ',
                  width: 120,
                  align: 'right' as const,
                  render: (_: unknown, l) => num(l.amount),
                },
              ],
            },
            { title: 'Số CT xử lý chênh lệch tỷ giá', width: 200, render: () => '' },
          ]}
        />
        <div className="settle-totals">
          <span>Số dòng = {rows.length}</span>
          <span>
            Số đối trừ: <b>{fmtNumber(rows.reduce((s, r) => s + r.amount, 0))}</b>
          </span>
        </div>
      </fieldset>
    </Modal>
  );
}

export const UnoffsetModal = withAccess(
  (props: { kind: DebtKind }) => [props.kind === 'receivable' ? 'receivables' : 'payables'],
  UnoffsetModalView,
);
