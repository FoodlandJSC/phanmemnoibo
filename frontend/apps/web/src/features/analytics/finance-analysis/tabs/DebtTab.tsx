import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { DebtFocus } from '@/features/accounting/debts';
import { DASH_AGING_LABELS, type AgingKey, type DebtKind, type DebtSummary } from '@foodland/shared';
import { useDashboard } from '@/features/analytics/dashboard';
import { ChartCard, EChart, StatTile, full, tipHtml } from '@/shared/charts/ec';
import { money, pct, type FinanceCtx } from '../lib/common';
import { DebtDrill, type DebtView } from '../components/DebtDrill';
import { columnBars, rankedBars } from '../lib/options';

const AGING_ORDER: AgingKey[] = ['notDue', 'd30', 'd60', 'over60', 'noDue'];
/** Chưa đến hạn: xanh; càng quá hạn lâu càng đậm (vàng, cam, đỏ, là màu trạng thái); không có hạn nợ: xám. */
const AGING_COLOR: Record<AgingKey, string> = { notDue: '#257de0', d30: '#fbb315', d60: '#f18a59', over60: '#dc3c3d', noDue: '#bcc2c9' };

function agingChart(debt: DebtSummary, partner: string) {
  const total = AGING_ORDER.reduce((sum, key) => sum + debt.aging[key], 0);
  return columnBars({
    labels: AGING_ORDER.map((key) => DASH_AGING_LABELS[key]),
    values: AGING_ORDER.map((key) => debt.aging[key]),
    colors: AGING_ORDER.map((key) => AGING_COLOR[key]),
    tips: AGING_ORDER.map((key) => tipHtml(DASH_AGING_LABELS[key], [{ name: 'Còn nợ', value: money(debt.aging[key]) }, { name: 'Tỷ trọng', value: pct(total > 0 ? debt.aging[key] / total : null) }], partner)),
  });
}

const agingTable = (debt: DebtSummary) => ({ head: ['Tuổi nợ', 'Còn nợ'], rows: AGING_ORDER.map((key) => [DASH_AGING_LABELS[key], Math.round(debt.aging[key])]) });

function OverdueRanking({ debt, title, kind, onPick }: { debt: DebtSummary; title: string; kind: string; onPick: (partnerId: string) => void }) {
  const rows = debt.topOverdue.filter((p) => p.overdue > 0);
  if (rows.length === 0) return null;
  return (
    <ChartCard
      title={title}
      note={`${kind} có số nợ quá hạn lớn nhất. Bấm vào một cột để xem họ đang nợ những hóa đơn nào; rê chuột để xem số ngày quá hạn.`}
      table={{ head: [kind, 'Nợ quá hạn', 'Số ngày'], rows: rows.map((p) => [p.name, Math.round(p.overdue), p.days]) }}
    >
      <EChart
        ariaLabel={title}
        height={Math.max(200, rows.length * 34 + 20)}
        onSelect={({ dataIndex }) => onPick(rows[dataIndex]!.partnerId)}
        option={rankedBars({
          labels: rows.map((p) => p.name),
          values: rows.map((p) => p.overdue),
          color: '#dc3c3d',
          tips: rows.map((p) => tipHtml(p.name, [{ name: 'Nợ quá hạn', value: money(p.overdue) }, { name: 'Hóa đơn quá hạn lâu nhất', value: `${full(p.days)} ngày` }], p.code)),
        })}
      />
    </ChartCard>
  );
}

/** Cơ cấu công nợ phải thu, phải trả và tuổi nợ. */
export function DebtTab({ ctx }: { ctx: FinanceCtx }) {
  const navigate = useNavigate();
  const current = useDashboard(ctx.dash);
  const [drill, setDrill] = useState<{ kind: DebtKind; view: DebtView } | null>(null);
  const cur = current.data;
  if (!cur) return <div className="fa-loading">Đang tính số liệu...</div>;
  const showIn = ctx.can('receivables');
  const showOut = ctx.can('payables');
  const r = cur.receivable;
  const p = cur.payable;
  const asOfText = `Chốt ngày ${cur.asOf.split('-').reverse().join('/')}`;
  const pickBucket = (kind: DebtKind, debt: DebtSummary) => ({ dataIndex }: { dataIndex: number }) => {
    const key = AGING_ORDER[dataIndex]!;
    if (debt.aging[key] > 0) setDrill({ kind, view: { type: 'bucket', key } });
  };
  return (
    <>
      <div className="fa-tiles">
        {showIn && (
          <>
            <StatTile label="Phải thu khách hàng" value={money(r.total)} note={`${asOfText}. Bấm để mở Công nợ phải thu`} onClick={() => navigate('/ban-hang/cong-no', { state: { label: 'Tất cả khách còn nợ', asOf: cur.asOf } satisfies DebtFocus })} />
            <StatTile label="Phải thu quá hạn" value={money(r.overdue)} note={`${pct(r.total > 0 ? r.overdue / r.total : null)} tổng phải thu. Bấm để mở Công nợ phải thu, lọc sẵn khách có nợ quá hạn`} onClick={() => navigate('/ban-hang/cong-no', { state: { label: 'Khách có nợ quá hạn', overdueOnly: true, asOf: cur.asOf } satisfies DebtFocus })} />
          </>
        )}
        {showOut && (
          <>
            <StatTile label="Phải trả nhà cung cấp" value={money(p.total)} note={`${asOfText}. Bấm để mở Công nợ phải trả`} onClick={() => navigate('/mua-hang/cong-no', { state: { label: 'Tất cả nhà cung cấp còn nợ', asOf: cur.asOf } satisfies DebtFocus })} />
            <StatTile label="Phải trả quá hạn" value={money(p.overdue)} note={`${pct(p.total > 0 ? p.overdue / p.total : null)} tổng phải trả. Bấm để mở Công nợ phải trả, lọc sẵn nhà cung cấp có nợ quá hạn`} onClick={() => navigate('/mua-hang/cong-no', { state: { label: 'Nhà cung cấp có nợ quá hạn', overdueOnly: true, asOf: cur.asOf } satisfies DebtFocus })} />
          </>
        )}
      </div>
      <div className="fa-grid">
        {showIn && (
          <ChartCard title="Tuổi nợ phải thu" note="Số còn nợ theo hóa đơn, từ chưa đến hạn đến quá hạn lâu nhất; cột cam, đỏ là phần cần đòi. Bấm vào một cột để xem các khách hàng trong nhóm đó." table={agingTable(r)}>
            <EChart ariaLabel="Tuổi nợ phải thu" option={agingChart(r, 'Phải thu')} onSelect={pickBucket('receivable', r)} />
          </ChartCard>
        )}
        {showOut && (
          <ChartCard title="Tuổi nợ phải trả" note="Số còn nợ nhà cung cấp theo hóa đơn; cột cam, đỏ là phần cần trả sớm để không bị cắt hàng. Bấm vào một cột để xem các nhà cung cấp trong nhóm đó." table={agingTable(p)}>
            <EChart ariaLabel="Tuổi nợ phải trả" option={agingChart(p, 'Phải trả')} onSelect={pickBucket('payable', p)} />
          </ChartCard>
        )}
        {showIn && <OverdueRanking debt={r} kind="Khách hàng" title="Khách hàng nợ quá hạn nhiều nhất" onPick={(partnerId) => setDrill({ kind: 'receivable', view: { type: 'partner', partnerId } })} />}
        {showOut && <OverdueRanking debt={p} kind="Nhà cung cấp" title="Nhà cung cấp cần trả gấp" onPick={(partnerId) => setDrill({ kind: 'payable', view: { type: 'partner', partnerId } })} />}
      </div>
      <p className="fa-foot">Hóa đơn không có hạn nợ không được tính là quá hạn (cột xám). Muốn xử lý từng khoản, mở Công nợ phải thu hoặc phải trả.</p>
      {drill && <DebtDrill kind={drill.kind} asOf={cur.asOf} initial={drill.view} onClose={() => setDrill(null)} />}
    </>
  );
}
