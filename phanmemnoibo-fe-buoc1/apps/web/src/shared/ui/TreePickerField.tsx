import { useState, type ReactNode } from 'react';
import { EllipsisOutlined } from '@ant-design/icons';
import { Button, Input, Modal, Space, Table } from 'antd';
import { toSlug } from '@/shared/lib/slug';

export interface TreeOption {
  code: string;
  name: string;
  isActive: boolean;
  children?: TreeOption[];
}

/** Giữ nhóm khớp điều kiện, cùng nhóm cha của nhóm con khớp. */
function filterTree(nodes: TreeOption[], match: (node: TreeOption) => boolean): TreeOption[] {
  return nodes.flatMap(({ children, ...node }) => {
    const kept = filterTree(children ?? [], match);
    if (kept.length > 0) return [{ ...node, children: kept }];
    return match(node) ? [node] : [];
  });
}

const namesOf = (nodes: TreeOption[]): [string, string][] =>
  nodes.flatMap((node) => [[node.code, node.name], ...namesOf(node.children ?? [])]);

interface TreePickerFieldProps {
  value?: string[];
  onChange?: (codes: string[]) => void;
  disabled?: boolean;
  tree: TreeOption[];
  /** Nhãn của ô, dùng cho trợ năng. */
  label: string;
  title: string;
  codeTitle: string;
  nameTitle: string;
  /** Nút "Thêm nhanh" khi chưa có form thêm. */
  onQuickAdd?: () => void;
  /** Form thêm nhanh; `pick` để tích luôn nhóm vừa thêm. */
  renderQuickAdd?: (api: { close: () => void; pick: (code: string) => void }) => ReactNode;
}

/** Ô chỉ đọc, bấm "..." để chọn nhiều nhóm trong cây. */
export function TreePickerField({
  value = [],
  onChange,
  disabled,
  tree,
  label,
  title,
  codeTitle,
  nameTitle,
  onQuickAdd,
  renderQuickAdd,
}: TreePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [keyword, setKeyword] = useState('');
  const [adding, setAdding] = useState(false);

  const names = new Map(namesOf(tree));

  const openPicker = () => {
    setPicked(value);
    setKeyword('');
    setOpen(true);
  };

  const confirm = () => {
    onChange?.(picked);
    setOpen(false);
  };

  // Nhóm đã ngừng theo dõi chỉ còn hiện nếu đang được chọn.
  const search = toSlug(keyword);
  const data = filterTree(
    tree,
    (n) => (n.isActive || value.includes(n.code)) && (!search || toSlug(`${n.code} ${n.name}`).includes(search)),
  );

  return (
    <>
      <Space.Compact block>
        <Input
          readOnly
          value={value.map((code) => names.get(code) ?? code).join('; ')}
          disabled={disabled}
          aria-label={label}
        />
        <Button icon={<EllipsisOutlined />} title="Chọn nhóm" onClick={openPicker} disabled={disabled} />
      </Space.Compact>

      <Modal
        open={open}
        title={title}
        width={560}
        onCancel={() => setOpen(false)}
        footer={[
          <Button key="add" onClick={renderQuickAdd ? () => setAdding(true) : onQuickAdd}>
            Thêm nhanh
          </Button>,
          <Button key="ok" type="primary" onClick={confirm}>
            Đồng ý
          </Button>,
          <Button key="cancel" onClick={() => setOpen(false)}>
            Hủy bỏ
          </Button>,
        ]}
      >
        <Input
          allowClear
          placeholder="Tìm theo mã hoặc tên nhóm"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          style={{ marginBottom: 8 }}
        />
        <Table<TreeOption>
          // Đổi key khi tìm để các nhóm cha mở sẵn.
          key={keyword}
          size="small"
          rowKey="code"
          columns={[
            { title: codeTitle, dataIndex: 'code' },
            { title: nameTitle, dataIndex: 'name' },
          ]}
          dataSource={data}
          pagination={false}
          scroll={{ y: 340 }}
          expandable={{ defaultExpandAllRows: true }}
          rowSelection={{
            checkStrictly: true,
            preserveSelectedRowKeys: true,
            selectedRowKeys: picked,
            onChange: (keys) => setPicked(keys as string[]),
          }}
        />
      </Modal>

      {adding &&
        renderQuickAdd?.({
          close: () => setAdding(false),
          pick: (code) => setPicked((codes) => [...codes, code]),
        })}
    </>
  );
}
