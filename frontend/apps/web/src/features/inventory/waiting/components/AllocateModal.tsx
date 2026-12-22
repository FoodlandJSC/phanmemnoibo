import { useEffect, useState } from 'react';
import type { ID, WaitingData } from '@foodland/shared';
import { fmtDate, fmtNumber } from '@/shared/lib/format';
import { Button, InputNumber, Modal, Select, Table, useAppApi } from '@/shared/ui';
import { groupKey, planGroup, toAllocations, type PlannedLine } from '../config/allocation';
import { useAllocate, useWaiting } from '../hooks/useWaiting';
import { withAccess } from '@/shared/ui';

interface AllocateModalProps {
  /** Vừa nhập hàng: chỉ chia hàng của phiếu này. */
  receiptNo?: string;
  /** Từ trang "Chờ hàng về": các dòng đã chọn. */
  lineIds?: ID[];
  onClose: () => void;
}

function buildGroups(data: WaitingData, receiptNo?: string, lineIds?: ID[]) {
  const lots = receiptNo ? data.lots.filter((l) => l.receiptNo === receiptNo) : data.lots;
  const inReceipt = new Set(lots.map(groupKey));
  const lines = data.lines.filter((l) =>
    lineIds ? lineIds.includes(l.id) : inReceipt.has(groupKey(l)),
  );
  const groups = [...new Set(lines.map(groupKey))].map((key) => ({
    key,
    lines: lines.filter((l) => groupKey(l) === key),
    lots: lots.filter((l) => groupKey(l) === key),
  }));
  // Cùng mặt hàng nhưng chờ ở kho khác thì phiếu này không đáp ứng được.
  const items = new Set(lots.map((l) => l.itemId));
  const elsewhere = receiptNo
    ? data.lines.filter((l) => items.has(l.itemId) && !inReceipt.has(groupKey(l))).length
    : 0;
  return { groups, elsewhere };
}

/** Phân bổ phiếu nhập cho các đơn đang chờ hàng; một lần đồng ý cho nhiều chứng từ. */
function AllocateModalView({ receiptNo, lineIds, onClose }: AllocateModalProps) {
  const { message } = useAppApi();
  const waiting = useWaiting();
  const allocate = useAllocate();
  const [typed, setTyped] = useState<Record<ID, number>>({});
  const [chosen, setChosen] = useState<Record<string, ID[]>>({});

  const ready = waiting.isFetchedAfterMount && waiting.data !== undefined;
  const { groups, elsewhere } = ready
    ? buildGroups(waiting.data, receiptNo, lineIds)
    : { groups: [], elsewhere: 0 };
  // Vừa nhập hàng mà không đơn nào chờ thì không hiện gì.
  const nothing = ready && groups.length === 0;
  useEffect(() => {
    if (nothing) onClose();
  }, [nothing, onClose]);
  if (!ready || nothing) return null;

  const plans = groups.map((group) => {
    const lots = group.lots.filter((l) => chosen[group.key]?.includes(l.id) ?? true);
    return { ...group, ...planGroup(group.lines, lots, typed) };
  });
  const allocations = plans.flatMap((p) => toAllocations(p.planned));
  const vouchers = new Set(allocations.map((a) => a.voucherId)).size;
  const over = plans.some((p) => p.over);

  const confirm = async () => {
    try {
      await allocate.mutateAsync(allocations);
      message.success(`Đã phân bổ hàng cho ${vouchers} đơn.`);
      onClose();
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Không phân bổ được.');
      setTyped({});
    }
  };

  const columns = [
    { title: 'Phiếu xuất', width: 100, render: (_: unknown, p: PlannedLine) => p.line.issueNo },
    {
      title: 'Ngày',
      width: 100,
      render: (_: unknown, p: PlannedLine) => fmtDate(p.line.orderDate),
    },
    { title: 'Chứng từ bán', width: 110, render: (_: unknown, p: PlannedLine) => p.line.voucherNo },
    {
      title: 'Khách hàng',
      ellipsis: true,
      render: (_: unknown, p: PlannedLine) => p.line.customerName,
    },
    {
      title: 'Đang chờ',
      width: 90,
      align: 'right' as const,
      render: (_: unknown, p: PlannedLine) => fmtNumber(p.line.quantity),
    },
    {
      title: 'Phân bổ',
      width: 110,
      render: (_: unknown, p: PlannedLine) => (
        <InputNumber
          size="small"
          min={0}
          max={p.line.quantity}
          value={p.quantity}
          aria-label={`Phân bổ ${p.line.issueNo}`}
          onChange={(value) =>
            setTyped((current) => ({
              ...current,
              [p.line.id]: Math.min(Number(value) || 0, p.line.quantity),
            }))
          }
        />
      ),
    },
    {
      title: 'Còn chờ',
      width: 80,
      align: 'right' as const,
      render: (_: unknown, p: PlannedLine) => fmtNumber(Math.max(p.line.quantity - p.quantity, 0)),
    },
    {
      title: 'Số phiếu nhập',
      width: 170,
      render: (_: unknown, p: PlannedLine) =>
        p.picks
          .map((x) =>
            p.picks.length > 1 ? `${x.lot.receiptNo} (${fmtNumber(x.quantity)})` : x.lot.receiptNo,
          )
          .join(', '),
    },
  ];

  return (
    <Modal
      open
      width="min(1000px, 95vw)"
      title={
        receiptNo ? `Hàng vừa nhập (${receiptNo}) đang có đơn chờ` : 'Phân bổ hàng cho đơn đang chờ'
      }
      onCancel={onClose}
      maskClosable={false}
      footer={[
        <Button key="later" onClick={onClose}>
          Để sau
        </Button>,
        <Button
          key="ok"
          type="primary"
          disabled={over || allocations.length === 0}
          loading={allocate.isPending}
          onClick={() => void confirm()}
        >
          Đồng ý
        </Button>,
      ]}
    >
      <div className="allocate-body">
        {plans.map((plan) => {
          const first = plan.lines[0]!;
          return (
            <section key={plan.key} className="allocate-group">
              <div className="allocate-head">
                <strong>
                  {first.itemCode} · {first.itemName}
                </strong>
                <span>Kho {first.warehouseCode}</span>
                {!receiptNo && plan.lots.length > 0 && (
                  <Select
                    mode="multiple"
                    size="small"
                    style={{ minWidth: 260 }}
                    aria-label="Lấy từ phiếu nhập"
                    placeholder="Chọn phiếu nhập"
                    value={chosen[plan.key] ?? plan.lots.map((l) => l.id)}
                    options={plan.lots.map((l) => ({
                      value: l.id,
                      label: `${l.receiptNo} (còn ${fmtNumber(l.remaining)})`,
                    }))}
                    onChange={(value: ID[]) =>
                      setChosen((current) => ({ ...current, [plan.key]: value }))
                    }
                  />
                )}
              </div>
              <Table<PlannedLine>
                size="small"
                pagination={false}
                rowKey={(p) => p.line.id}
                columns={columns}
                dataSource={plan.planned}
              />
              <div className={plan.over ? 'picker-note picker-short' : 'picker-note'}>
                {plan.over
                  ? `Số phân bổ vượt số hàng có (${fmtNumber(plan.available)} ${first.unit}).`
                  : plan.available === 0
                    ? 'Chưa có phiếu nhập còn hàng ở kho này.'
                    : `Có ${fmtNumber(plan.available)} ${first.unit} · phân bổ ${fmtNumber(plan.allocated)} · còn lại ${fmtNumber(plan.available - plan.allocated)}${plan.short ? '. Không đủ cho mọi đơn, nhập số phân bổ cho đơn cần xuất.' : ''}`}
              </div>
            </section>
          );
        })}
        {elsewhere > 0 && (
          <div className="picker-note">
            Còn {elsewhere} dòng chờ cùng mặt hàng ở kho khác, xem tại Kho → Chờ hàng về.
          </div>
        )}
      </div>
    </Modal>
  );
}

export const AllocateModal = withAccess(
  ['waiting', 'stockVouchers', 'purchaseVouchers'],
  AllocateModalView,
);
