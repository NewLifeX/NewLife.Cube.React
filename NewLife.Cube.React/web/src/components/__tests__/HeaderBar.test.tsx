/**
 * 顶栏：左右/顶部/混合布局切换；外观按钮打开抽屉；历史 ~/ 菜单可生成面包屑。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HeaderBar from '@/layouts/MainLayout/HeaderBar';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { useLayoutStore } from '@/stores/layout';
import { useSiteStore } from '@/stores/site';
import { useUserStore } from '@/stores/user';
import { resetAppearance } from '@/stores/theme';

vi.mock('@/components/NavbarSearch', () => ({ default: () => <div data-testid="navbar-search" /> }));
vi.mock('@/components/NotificationBell', () => ({ default: () => null }));
vi.mock('@/components/LanguageSwitch', () => ({ default: () => null }));
vi.mock('@/components/UserMenu', () => ({ default: () => null }));
vi.mock('@/components/ModeSwitcher', () => ({ default: () => null }));

const menus: FlatMenuItem[] = [
  { id: 1, name: 'system', path: '/Admin', title: '系统管理', visible: true },
  { id: 2, name: 'user', path: '~/Admin/User', title: '用户管理', visible: true, parentId: 1 },
];

describe('HeaderBar 顶栏', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAppearance();
    localStorage.clear();
    useLayoutStore.getState().setMode('side');
    useMenuStore.setState({ flatMenus: menus, activePath: '' });
    useSiteStore.setState({ config: null });
    useUserStore.setState({ userInfo: null });
  });

  it('保留“切换布局”入口并可切换，外观按钮可打开抽屉', async () => {
    render(
      <MemoryRouter initialEntries={['/Admin/User']}>
        <HeaderBar />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByLabelText('切换布局'));
    expect(await screen.findByText('顶部布局')).toBeInTheDocument();
    expect(screen.getByText('混合布局')).toBeInTheDocument();
    expect(screen.getByText('左右布局')).toBeInTheDocument();
    fireEvent.click(screen.getByText('顶部布局'));
    expect(useLayoutStore.getState().mode).toBe('top');
    expect(localStorage.getItem('cube-layout-mode')).toBe('top');

    const trigger = screen.getByTestId('open-appearance');
    expect(trigger).toHaveAttribute('aria-label', '外观');
    fireEvent.click(trigger);
    expect(await screen.findByTestId('appearance-drawer')).toBeInTheDocument();
  });

  it('面包屑识别 ~/ 历史前缀菜单及父级链', () => {
    render(
      <MemoryRouter initialEntries={['/Admin/User']}>
        <HeaderBar />
      </MemoryRouter>,
    );
    expect(screen.getByText('系统管理')).toBeInTheDocument();
    expect(screen.getByText('用户管理')).toBeInTheDocument();
  });
});
