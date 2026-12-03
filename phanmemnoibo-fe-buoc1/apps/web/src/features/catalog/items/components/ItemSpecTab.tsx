import { InfoCircleOutlined } from '@ant-design/icons';
import type { SpecCode } from '@foodland/shared';
import { Button, Checkbox, Form, Input } from '@/shared/ui';

interface ItemSpecTabProps {
  enabled: boolean;
  rows: SpecCode[];
  onChange: (rows: SpecCode[]) => void;
  onNotReady: () => void;
}

/** Tab "4. Mã quy cách": theo dõi chi tiết theo màu sắc, kích cỡ... */
export function ItemSpecTab({ enabled, rows, onChange, onNotReady }: ItemSpecTabProps) {
  const patch = (index: number, change: Partial<SpecCode>) =>
    onChange(rows.map((row) => (row.index === index ? { ...row, ...change } : row)));

  return (
    <>
      <div className="item-tab-line">
        <Form.Item name="trackSpec" valuePropName="checked" noStyle>
          <Checkbox>Theo dõi vật tư, hàng hóa theo mã quy cách</Checkbox>
        </Form.Item>
        <div className="toolbar-spacer" />
        <Button type="link" onClick={onNotReady}>
          Danh sách chứng từ phát sinh mã quy cách
        </Button>
      </div>
      <div className="item-tab-note">
        <InfoCircleOutlined />
        <span>Cho phép theo dõi chi tiết VTHH theo từng chi tiết cụ thể như màu sắc, kích cỡ, ...</span>
      </div>
      <table className="spec-table">
        <thead>
          <tr>
            <th />
            <th>Mã quy cách</th>
            <th>Tên hiển thị</th>
            <th>Cho phép trùng</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.index}>
              <td>
                <Checkbox
                  aria-label={`Dùng mã quy cách ${row.index}`}
                  disabled={!enabled}
                  checked={row.enabled}
                  onChange={(e) => patch(row.index, { enabled: e.target.checked })}
                />
              </td>
              <td>Mã quy cách {row.index}</td>
              <td>
                <Input
                  variant="borderless"
                  disabled={!enabled || !row.enabled}
                  placeholder="Nhập tên mã quy cách. VD: Màu sắc, Kích cỡ..."
                  value={row.label}
                  onChange={(e) => patch(row.index, { label: e.target.value })}
                />
              </td>
              <td>
                <Checkbox
                  aria-label={`Cho phép trùng mã quy cách ${row.index}`}
                  disabled={!enabled || !row.enabled}
                  checked={row.allowDuplicate}
                  onChange={(e) => patch(row.index, { allowDuplicate: e.target.checked })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
