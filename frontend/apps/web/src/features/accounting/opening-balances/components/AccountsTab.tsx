import { useCallback, useMemo, useState } from 'react';
import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import type { ColDef, RowClassParams } from 'ag-grid-community';
import { buildGroupTree, flattenGroupTree, type Account, type OpeningAmounts, type OpeningOverview, type TreeNode } from '@foodland/shared';
import { useAccounts } from '@/features/catalog/accounts';
import { TreeCell } from '@/shared/catalog';
import { DataGrid, useListGrid } from '@/shared/grid';
import { exportGrid } from '@/shared/grid/exportGrid';
import { Select, Toolbar } from '@/shared/ui';
import { openingApi } from '../api/openingApi';
import { amountColumn, sumOf } from '../config/columns';
import { useOpeningMutation } from '../hooks/useOpening';
import { AccountBalanceModal } from './AccountBalanceModal';
import { BankBalanceModal } from './BankBalanceModal';
import { PartnerBalanceModal } from './PartnerBalanceModal';
import { useBalanceActions } from './useBalanceActions';

type Row = TreeNode<Account> & OpeningAmounts & { collapsed?: boolean; totalLabel?: string };

const DEFAULT_COL_DEF: ColDef = { sortable: false };

/** Tab "Số dư tài khoản": cây tài khoản, tài khoản tổng hợp là tổng các tài khoản con. */
export function AccountsTab({ overview, onReload }: { overview: OpeningOverview | undefined; onReload: () => void }) {
  const accounts = useAccounts();
  const { apiRef, selectedId, gridProps } = useListGrid<Row>();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [filtering, setFiltering] = useState(false);
  const [entering, setEntering] = useState<Row | null>(null);
  const remove = useOpeningMutation(openingApi.removeAccount);

  const nodes = useMemo(() => {
    const entries = overview ? [...overview.accounts, ...overview.banks, ...overview.partners] : [];
    const flat = flattenGroupTree(buildGroupTree(accounts.data ?? []));
    const totals = new Map<string, OpeningAmounts>();
    // Con đứng sau cha nên duyệt ngược để cộng dồn từ dưới lên.
    for (const node of [...flat].reverse()) {
      const own = sumOf(entries.filter((e) => e.accountNo === node.code));
      const below = totals.get(node.id) ?? { debit: 0, credit: 0 };
      const total = { debit: own.debit + below.debit, credit: own.credit + below.credit };
      totals.set(node.id, total);
      if (node.parentId) {
        const parent = totals.get(node.parentId) ?? { debit: 0, credit: 0 };
        totals.set(node.parentId, { debit: parent.debit + total.debit, credit: parent.credit + total.credit });
      }
    }
    return flat.map((node): Row => ({ ...node, ...totals.get(node.id)! }));
  }, [accounts.data, overview]);

  const rows = useMemo<Row[]>(() => {
    let hiddenBelow = Infinity;
    return nodes.flatMap((node) => {
      if (!filtering) {
        if (node.depth > hiddenBelow) return [];
        hiddenBelow = collapsed.has(node.id) ? node.depth : Infinity;
      }
      return [{ ...node, collapsed: !filtering && collapsed.has(node.id) }];
    });
  }, [nodes, collapsed, filtering]);

  const toggle = useCallback((id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const columns = useMemo<ColDef<Row>[]>(
    () => [
      { colId: 'code', headerName: 'Số tài khoản', width: 200, valueGetter: (p) => p.data?.code, cellRenderer: TreeCell, cellRendererParams: { onToggle: toggle }, equals: () => false },
      { field: 'name', headerName: 'Tên tài khoản', flex: 1, minWidth: 300 },
      amountColumn<Row>('debit'),
      amountColumn<Row>('credit'),
    ],
    [toggle],
  );

  const parentIds = useMemo(() => nodes.filter((n) => n.hasChildren).map((n) => n.id), [nodes]);
  const allCollapsed = parentIds.length > 0 && parentIds.every((id) => collapsed.has(id));
  const totalRow = useMemo(
    () => [{ id: '__total__', totalLabel: `Số dòng = ${nodes.length}`, ...sumOf(nodes.filter((n) => n.depth === 0)) } as Row],
    [nodes],
  );

  const selected = nodes.find((n) => n.id === selectedId);
  // Chỉ tài khoản chi tiết, có số dư mới nhập được.
  const canEnter = Boolean(selected && !selected.hasChildren && selected.nature !== 'none');
  const plain = overview?.accounts.find((a) => a.accountNo === selected?.code);

  const { actions, dialogs } = useBalanceActions({
    scope: 'accounts',
    onEnter: () => selected && setEntering(selected),
    canEnter,
    onDelete: () => remove.mutateAsync(plain!.id),
    deleteTarget: plain && `tài khoản ${plain.accountNo}`,
    onReload,
    onExport: () => apiRef.current && exportGrid(apiRef.current, 'so-du-tai-khoan', 'Số dư đầu kỳ - Tài khoản'),
    extra: [
      {
        key: 'collapse',
        label: allCollapsed ? 'Mở rộng' : 'Thu gọn',
        icon: allCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />,
        onClick: () => setCollapsed(new Set(allCollapsed ? [] : parentIds)),
      },
    ],
  });

  const close = () => setEntering(null);

  return (
    <>
      <Toolbar actions={actions} />
      <div className="filter-bar">
        <label>Loại tiền</label>
        <Select size="small" style={{ width: 90 }} value="TH" options={[{ value: 'TH', label: 'TH' }]} />
      </div>
      <div className="page-grid">
        <DataGrid<Row>
          {...gridProps}
          rowData={rows}
          columnDefs={columns}
          defaultColDef={DEFAULT_COL_DEF}
          getRowClass={(p: RowClassParams<Row>) => (p.data?.hasChildren ? 'tree-parent' : undefined)}
          pinnedBottomRowData={totalRow}
          loading={accounts.isLoading || !overview}
          onFilterChanged={(e) => setFiltering(e.api.isAnyFilterPresent())}
          onRowDoubleClicked={(e) => e.data && !e.node.rowPinned && !e.data.hasChildren && e.data.nature !== 'none' && setEntering(e.data)}
        />
      </div>
      {entering &&
        (entering.trackBankAccount ? (
          <BankBalanceModal accountNo={entering.code} onClose={close} />
        ) : entering.trackObject ? (
          <PartnerBalanceModal kind={entering.objectKind} accountNo={entering.code} onClose={close} />
        ) : (
          <AccountBalanceModal account={entering} current={{ debit: entering.debit, credit: entering.credit }} onClose={close} />
        ))}
      {dialogs}
    </>
  );
}
