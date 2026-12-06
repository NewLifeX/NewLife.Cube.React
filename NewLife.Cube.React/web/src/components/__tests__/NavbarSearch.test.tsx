/**
 * NavbarSearch 导航搜索交互测试（jsdom 隔离浏览器）
 *
 * 覆盖：显式 searchable=false 的菜单不进入下拉候选；未标记 searchable 的隐藏菜单仍可搜索；
 * 仅 mock 皮肤设置与页面跳转，菜单数据直接注入 store，不访问后端。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NavbarSearch from '../NavbarSearch';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { useSiteStore } from '@/stores/site';

vi.mock('@/stores/reactSetting', () => ({
  useReactSetting: () => ({ formStyle: 'inline', descMode: 1, inputClear: false, areaPickerStyle: 'cascader' }),
}));

const menus: FlatMenuItem[] = [
  { id: 1, name: 'system', path: '/Admin', title: '系统管理', visible: true },
  { id: 2, name: 'user', path: '/Admin/User', title: '用户管理', visible: true, parentId: 1 },
  { id: 3, name: 'userOnline', path: '/Admin/UserOnline', title: '用户在线', visible: false, parentId: 1 },
  { id: 4, name: 'tenant', path: '/Admin/Tenant', title: '租户管理', visible: true, parentId: 1 },
  {
    id: 5,
    name: 'tenantUser',
    path: '/Admin/TenantUser',
    title: '租户关系',
    visible: false,
    parentId: 1,
    searchable: false,
  },
];

/** 打开下拉并输入关键字 */
function typeKeyword(keyword: string) {
  const input = screen.getByPlaceholderText('搜索菜单');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: keyword } });
  return input;
}

describe('NavbarSearch 导航搜索', () => {
  beforeEach(() => {
    useMenuStore.setState({ flatMenus: menus, activePath: '' });
    useSiteStore.setState({ config: null });
  });

  it('显式 searchable=false 的菜单不出现在候选，searchable=true 的正常命中', async () => {
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );

    typeKeyword('租户');
    await waitFor(() => expect(screen.getByText('租户管理')).toBeInTheDocument());
    expect(screen.queryByText('租户关系')).not.toBeInTheDocument();
  });

  it('未标记 searchable 的隐藏菜单沿用原行为，仍参与搜索', async () => {
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );

    typeKeyword('在线');
    await waitFor(() => expect(screen.getByText('用户在线')).toBeInTheDocument());
  });
});
