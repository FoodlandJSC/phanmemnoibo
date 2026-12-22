import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarChartOutlined, LogoutOutlined, SearchOutlined, UserOutlined } from '@ant-design/icons';
import { Avatar, useProfile } from '@/features/system/account';
import { useLogout } from '@/features/system/auth';
import dayjs from '@/shared/lib/dayjs';
import { toSlug } from '@/shared/lib/slug';
import { useHotkey } from '@/shared/hooks/useHotkey';
import { AutoComplete, Button, DatePicker, Dropdown, Menu, type MenuProps } from '@/shared/ui';
import { useNavAccess } from '../access';
import { COMPANY_NAME } from '../config';
import { useOpenActionDialog } from './ActionDialogContext';
import {
  accountPage,
  catalogGroups,
  catalogPath,
  flattenNav,
  navModules,
  openingBalancesPage,
  systemMenu,
} from '../nav';

type MenuItems = NonNullable<MenuProps['items']>;

const leaf = (path: string, label: string) => ({ key: path, label });

const LOGOUT_KEY = 'file:logout';

type NavAccess = ReturnType<typeof useNavAccess>;

/** Menu trên cùng chỉ gồm những mục người đang đăng nhập vào được. */
function buildMenu({ canSee, canSeeModule }: NavAccess): MenuItems {
  const catalogItems: MenuItems = catalogGroups.flatMap((group) => {
    if (group.items.length === 0) {
      return canSee(catalogPath(group.label)) ? [leaf(catalogPath(group.label), group.label)] : [];
    }
    const children = group.items
      .filter((item) => canSee(catalogPath(item)))
      .map((item) => leaf(catalogPath(item), item));
    return children.length
      ? [{ key: `g:catalog:${group.label}`, label: group.label, children }]
      : [];
  });
  const business = navModules.filter(canSeeModule).map((module) => ({
    key: `g:business:${module.key}`,
    label: module.label,
    children: module.tabs.filter((tab) => canSee(tab.path)).map((tab) => leaf(tab.path, tab.label)),
  }));
  const system = systemMenu
    .filter((page) => canSee(page.path))
    .map((page) => leaf(page.path, page.label));

  return [
    {
      key: 'g:file',
      label: 'Tệp',
      children: [
        leaf(accountPage.path, accountPage.label),
        { key: LOGOUT_KEY, label: 'Đăng xuất' },
      ],
    },
    ...(catalogItems.length
      ? [{ key: 'g:catalog', label: 'Danh mục', children: catalogItems }]
      : []),
    {
      key: 'g:business',
      label: 'Nghiệp vụ',
      children: [
        ...business,
        ...(canSee(openingBalancesPage.path)
          ? [
              { type: 'divider' as const },
              leaf(openingBalancesPage.path, openingBalancesPage.label),
            ]
          : []),
      ],
    },
    ...(system.length ? [{ key: 'g:system', label: 'Hệ thống', children: system }] : []),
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
}

const SEARCH_INPUT_ID = 'global-search';

/** Thanh trên cùng: menu, tìm tính năng (Ctrl+Q), công ty, Báo cáo, Tìm chứng từ, Ngày hạch toán. */
export function TopBar() {
  const navigate = useNavigate();
  const openDialog = useOpenActionDialog();
  const access = useNavAccess();
  const entries = useMemo(
    () => flattenNav().filter((entry) => access.canSee(entry.path)),
    [access],
  );
  const menuItems = useMemo(() => buildMenu(access), [access]);
  const { data: profile } = useProfile();
  const logout = useLogout();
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
    const entry = entries.find((e) => e.path === path);
    if (entry?.dialog) openDialog(entry.dialog, entry.method);
    else navigate(path);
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
        // Số mục đổi theo quyền; để antd tự thu gọn thì nó tính sai bề rộng và dồn vào "...".
        disabledOverflow
        items={menuItems}
        className="topbar-menu"
        onClick={({ key }) => {
          if (key === LOGOUT_KEY) logout.mutate();
          else if (key.startsWith('/')) navigate(key);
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
      <Button
        size="small"
        type="text"
        icon={<BarChartOutlined />}
        onClick={() => navigate('/bao-cao')}
      >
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
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: accountPage.path, icon: <UserOutlined />, label: accountPage.label },
            { type: 'divider' },
            { key: LOGOUT_KEY, icon: <LogoutOutlined />, label: 'Đăng xuất' },
          ],
          onClick: ({ key }) => (key === LOGOUT_KEY ? logout.mutate() : navigate(key)),
        }}
      >
        <button type="button" className="topbar-user">
          <Avatar src={profile?.avatar ?? ''} name={profile?.firstName} /> {profile?.firstName}
        </button>
      </Dropdown>
    </header>
  );
}
