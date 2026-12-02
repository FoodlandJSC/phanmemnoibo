import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChartOutlined, SearchOutlined, UserOutlined } from '@ant-design/icons';
import dayjs from '@/shared/lib/dayjs';
import { toSlug } from '@/shared/lib/slug';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { AutoComplete, Button, DatePicker, Menu, type MenuProps } from '@/shared/ui';
import { COMPANY_NAME } from '../config';
import { catalogGroups, catalogPath, flattenNav, navModules, systemMenu } from '../nav';

type MenuItems = NonNullable<MenuProps['items']>;

const leaf = (path: string, label: string) => ({ key: path, label });

const catalogItems: MenuItems = catalogGroups.map((group) =>
  group.items.length === 0
    ? leaf(catalogPath(group.label), group.label)
    : {
        key: `g:catalog:${group.label}`,
        label: group.label,
        children: group.items.map((item) => leaf(catalogPath(item), item)),
      },
);

const topMenuItems: MenuItems = [
  {
    key: 'g:file',
    label: 'Tệp',
    children: [{ key: 'file:logout', label: 'Đăng xuất', disabled: true }],
  },
  { key: 'g:catalog', label: 'Danh mục', children: catalogItems },
  {
    key: 'g:business',
    label: 'Nghiệp vụ',
    children: navModules.map((module) => ({
      key: `g:business:${module.key}`,
      label: module.label,
      children: module.tabs.map((tab) => leaf(tab.path, tab.label)),
    })),
  },
  {
    key: 'g:system',
    label: 'Hệ thống',
    children: systemMenu.map((page) => leaf(page.path, page.label)),
  },
  {
    key: 'g:utils',
    label: 'Tiện ích',
    children: [{ key: 'utils:none', label: 'Chưa có tiện ích', disabled: true }],
  },
  {
    key: 'g:help',
    label: 'Trợ giúp',
    children: [{ key: 'help:none', label: 'Chưa có nội dung', disabled: true }],
  },
];

const SEARCH_INPUT_ID = 'global-search';

/** Thanh trên cùng: menu, tìm tính năng (Ctrl+Q), công ty, Báo cáo, Tìm chứng từ, Ngày hạch toán. */
export function TopBar() {
  const navigate = useNavigate();
  const entries = useMemo(() => flattenNav(), []);
  const [searchText, setSearchText] = useState('');
  const [options, setOptions] = useState<{ value: string; label: string }[]>([]);

  useHotkey('ctrl+q', () => document.getElementById(SEARCH_INPUT_ID)?.focus());

  const handleSearch = (query: string) => {
    const key = toSlug(query);
    if (!key) {
      setOptions([]);
      return;
    }
    setOptions(
      entries
        .filter((entry) => toSlug(`${entry.group} ${entry.label}`).includes(key))
        .slice(0, 12)
        .map((entry) => ({ value: entry.path, label: `${entry.group} › ${entry.label}` })),
    );
  };

  const handleSelect = (path: string) => {
    navigate(path);
    // Đặt lại ô tìm sau khi AutoComplete tự điền giá trị đã chọn.
    setTimeout(() => {
      setSearchText('');
      setOptions([]);
    }, 0);
  };

  return (
    <header className="shell-topbar">
      <div className="topbar-brand">Foodland</div>
      <Menu
        mode="horizontal"
        selectable={false}
        items={topMenuItems}
        className="topbar-menu"
        onClick={({ key }) => {
          if (key.startsWith('/')) navigate(key);
        }}
      />
      <AutoComplete
        id={SEARCH_INPUT_ID}
        size="small"
        style={{ width: 240 }}
        placeholder="Tìm tính năng (Ctrl + Q)"
        value={searchText}
        options={options}
        filterOption={false}
        allowClear
        onSearch={handleSearch}
        onChange={setSearchText}
        onSelect={handleSelect}
      />
      <div className="topbar-spacer" />
      <span className="topbar-company">
        Đang làm việc trên: <b>{COMPANY_NAME}</b>
      </span>
      <Button size="small" type="text" icon={<BarChartOutlined />} onClick={() => navigate('/bao-cao')}>
        Báo cáo
      </Button>
      <Button
        size="small"
        type="text"
        icon={<SearchOutlined />}
        onClick={() => navigate('/tim-chung-tu')}
      >
        Tìm chứng từ
      </Button>
      <span className="topbar-label">Ngày hạch toán</span>
      <DatePicker size="small" allowClear={false} format="DD/MM/YYYY" defaultValue={dayjs()} />
      <span className="topbar-user">
        <UserOutlined /> ADMIN
      </span>
    </header>
  );
}
