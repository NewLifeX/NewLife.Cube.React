/**
 * UserNav 组件测试
 *
 * 覆盖：本人账户导航与跳转、多租户开关、管理员目标摘要、
 * 激活态、目标摘要加载 / 失败回退、非管理员与普通页面隐藏。
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import UserNav from '../UserNav';

const state = vi.hoisted(() => ({
  userInfo: null as Record<string, unknown> | null,
  getDetail: vi.fn(),
}));

vi.mock('@/stores/user', () => ({
  useUserInfo: () => state.userInfo,
}));

vi.mock('@/api', () => ({
  api: {
    page: {
      getDetail: state.getDetail,
    },
  },
}));

/** 以指定地址与用户状态渲染导航条 */
function renderNav(entry: string, userInfo: Record<string, unknown> | null) {
  state.userInfo = userInfo;
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <UserNav />
    </MemoryRouter>,
  );
}

describe('UserNav', () => {
  beforeEach(() => {
    state.userInfo = null;
    state.getDetail.mockReset();
    state.getDetail.mockResolvedValue({
      code: 0,
      data: { DisplayName: '张明', Name: 'zhangming', RoleNames: '系统管理员' },
    });
  });

  it('本人资料页显示账户导航，当前项带 aria-current，点击可切到安全中心', async () => {
    renderNav('/profile', { id: 7, isSystemAdmin: false, enableTenant: true });

    const nav = screen.getByTestId('user-nav');
    expect(nav).toHaveAttribute('data-user-nav-kind', 'account');
    for (const label of ['资料概览', '账号安全', '我的租户']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
    }
    const active = screen.getByRole('link', { name: '资料概览' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '账号安全' })).not.toHaveAttribute('aria-current');

    fireEvent.click(screen.getByRole('link', { name: '账号安全' }));
    await waitFor(() => {
      expect(screen.getByRole('link', { name: '账号安全' })).toHaveAttribute('aria-current', 'page');
    });
    expect(screen.getByRole('link', { name: '资料概览' })).not.toHaveAttribute('aria-current');
    expect(state.getDetail).not.toHaveBeenCalled();
  });

  it('关闭多租户时隐藏「我的租户」；已在租户页时仍显示并激活', () => {
    const first = renderNav('/profile', { id: 7, enableTenant: false });
    expect(screen.queryByRole('link', { name: '我的租户' })).not.toBeInTheDocument();
    first.unmount();

    renderNav('/profile/tenants', { id: 7, enableTenant: false });
    const tenants = screen.getByRole('link', { name: '我的租户' });
    expect(tenants).toHaveAttribute('aria-current', 'page');
    expect(tenants).toHaveAttribute('href', '/profile/tenants');
  });

  it('管理员在令牌页看到六项、目标摘要、返回链接与目标 id 保持', async () => {
    renderNav('/Admin/UserToken?userId=42', { id: 1, isSystemAdmin: true });

    const nav = screen.getByTestId('user-nav');
    expect(nav).toHaveAttribute('data-user-nav-kind', 'user');
    expect(nav).toHaveAttribute('data-target-id', '42');
    expect(await screen.findByText('张明')).toBeInTheDocument();
    expect(screen.getByText('@zhangming · 系统管理员')).toBeInTheDocument();
    expect(screen.getByTestId('user-nav-back')).toHaveAttribute('href', '/Admin/User');

    for (const label of ['资料详情', '关联账号', '令牌', 'OAuth 日志', '操作日志', '通知记录']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: '令牌' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '资料详情' })).toHaveAttribute(
      'href',
      '/Admin/User/Detail/42',
    );
    expect(screen.getByRole('link', { name: '关联账号' })).toHaveAttribute(
      'href',
      '/Admin/UserConnect?userId=42',
    );
    expect(screen.getByRole('link', { name: '通知记录' })).toHaveAttribute(
      'href',
      '/Admin/NotificationRecord?userId=42&channel=InApp',
    );
    expect(state.getDetail).toHaveBeenCalledWith('/Admin/User', 42);
  });

  it('摘要加载中先显示「用户 #42」并可导航，完成后更新为显示名', async () => {
    let resolveDetail: ((value: unknown) => void) | undefined;
    state.getDetail.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDetail = resolve;
      }),
    );
    renderNav('/Admin/Log?userId=42', { id: 1, isSystemAdmin: true });

    expect(screen.getByTestId('user-nav-target-name')).toHaveTextContent('用户 #42');
    expect(screen.getByTestId('user-nav-loading')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '操作日志' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('link')).toHaveLength(7); // 返回 + 6 项

    await act(async () => {
      resolveDetail?.({ code: 0, data: { DisplayName: '张明', Name: 'zhangming' } });
    });
    await waitFor(() => {
      expect(screen.getByTestId('user-nav-target-name')).toHaveTextContent('张明');
    });
    expect(screen.queryByTestId('user-nav-loading')).not.toBeInTheDocument();
  });

  it('摘要请求失败时退回「用户 #id」，不阻断导航也不展示账号角色', async () => {
    state.getDetail.mockRejectedValueOnce(new Error('network'));
    renderNav('/Admin/Log?userId=42', { id: 1, isSystemAdmin: true });

    expect(await screen.findByText('用户 #42')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(7);
    expect(screen.queryByText('@zhangming')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '操作日志' })).toHaveAttribute('aria-current', 'page');
  });

  it('长用户名在 DOM 中保留 title 全称，名称元素承受省略样式', async () => {
    state.getDetail.mockResolvedValueOnce({
      code: 0,
      data: { DisplayName: '阿布都热依木·买买提江·艾力', Name: 'abudureyimu' },
    });
    renderNav('/Admin/User/Detail/1088', { id: 1, isSystemAdmin: true });

    const name = await screen.findByTestId('user-nav-target-name');
    expect(name).toHaveTextContent('阿布都热依木·买买提江·艾力');
    expect(name).toHaveAttribute('title', '阿布都热依木·买买提江·艾力');
    expect(name).toHaveClass('cube-user-nav-name');
  });

  it('详情页的 ?tab= 不改变 UserNav 激活项（页内 Tabs 保留自己的状态）', async () => {
    renderNav('/Admin/User/Detail/42?tab=tokens', { id: 1, isSystemAdmin: true });
    expect(await screen.findByText('张明')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '资料详情' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '令牌' })).not.toHaveAttribute('aria-current');
  });

  it('编辑页激活资料详情；?Id= 与 ?id= 同样可解析目标', async () => {
    const first = renderNav('/Admin/User/Edit?Id=42', { id: 1, isSystemAdmin: true });
    expect(await screen.findByText('张明')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '资料详情' })).toHaveAttribute('aria-current', 'page');
    first.unmount();

    const second = renderNav('/Admin/User/Edit?id=7', { id: 1, isSystemAdmin: true });
    expect(await screen.findByTestId('user-nav')).toHaveAttribute('data-target-id', '7');
    second.unmount();
  });

  it('非管理员通过 ?userId= 指向他人时不渲染也不请求摘要', () => {
    renderNav('/Admin/UserToken?userId=42', { id: 1, isSystemAdmin: false });
    expect(screen.queryByTestId('user-nav')).not.toBeInTheDocument();
    expect(state.getDetail).not.toHaveBeenCalled();
  });

  it('缺少 isSystemAdmin 字段按无权限处理；普通页面同样不渲染', () => {
    const first = renderNav('/Admin/UserToken?userId=42', { id: 1 });
    expect(screen.queryByTestId('user-nav')).not.toBeInTheDocument();
    expect(state.getDetail).not.toHaveBeenCalled();
    first.unmount();

    renderNav('/Admin/User', { id: 1, isSystemAdmin: true });
    expect(screen.queryByTestId('user-nav')).not.toBeInTheDocument();
  });
});
