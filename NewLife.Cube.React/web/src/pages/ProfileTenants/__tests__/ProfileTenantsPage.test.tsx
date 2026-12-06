/**
 * 我的租户页面单测
 *
 * 覆盖：全部成员关系（含停用/不可切换）、仅允许 canSwitch 项切换、系统管理员返回管理后台、
 * 加载/错误/重试/空态/多租户关闭状态。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProfileTenantsPage from '../index';

const mocks = vi.hoisted(() => ({
  fetchTenantMemberships: vi.fn(),
  switchTenant: vi.fn(),
}));

vi.mock('@/api/tenants', () => mocks);

function buildPayload(currentTenantId = 1, isSystemAdmin = true) {
  return {
    enableTenant: true,
    currentTenantId,
    isSystemAdmin,
    items: [
      {
        tenantId: 1,
        code: 't1',
        name: '测试租户',
        enable: true,
        tenantEnable: true,
        roleNames: '管理员',
        joinTime: '2026-01-01T00:00:00',
        isCurrent: currentTenantId === 1,
        canSwitch: true,
      },
      {
        tenantId: 2,
        code: 't2',
        name: '可切换租户',
        enable: true,
        tenantEnable: true,
        roleNames: '成员',
        joinTime: '2026-02-01T00:00:00',
        isCurrent: currentTenantId === 2,
        canSwitch: true,
      },
      {
        tenantId: 3,
        code: 't3',
        name: '成员停用租户',
        enable: false,
        tenantEnable: true,
        roleNames: '访客',
        joinTime: '2026-03-01T00:00:00',
        isCurrent: false,
        // 后端 TenantMembershipHelper：租户启用时，系统管理员即使成员停用也允许切换
        canSwitch: isSystemAdmin,
      },
      {
        tenantId: 4,
        code: 't4',
        name: '租户停用租户',
        enable: true,
        tenantEnable: false,
        roleNames: '访客',
        joinTime: '2026-04-01T00:00:00',
        isCurrent: false,
        canSwitch: false,
      },
    ],
  };
}

function renderPage() {
  return render(
    <AntApp>
      <MemoryRouter initialEntries={['/profile/tenants']}>
        <Routes>
          <Route path="/profile/tenants" element={<ProfileTenantsPage />} />
          <Route path="/profile" element={<div>个人中心页</div>} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );
}

describe('ProfileTenantsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      value: { reload: vi.fn(), href: '' },
      writable: true,
    });
    mocks.fetchTenantMemberships.mockResolvedValue(buildPayload());
    mocks.switchTenant.mockResolvedValue(undefined);
  });

  it('展示全部成员关系，包括停用成员与停用租户', async () => {
    renderPage();

    expect(await screen.findByText('测试租户')).toBeInTheDocument();
    expect(screen.getByText('可切换租户')).toBeInTheDocument();
    expect(screen.getByText('成员停用租户')).toBeInTheDocument();
    expect(screen.getByText('租户停用租户')).toBeInTheDocument();
    expect(screen.getAllByText('成员已停用')).toHaveLength(1);
    expect(screen.getAllByText('租户已停用').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('管理员')).toBeInTheDocument();
    expect(screen.getByText('返回管理后台')).toBeInTheDocument();

    // 系统管理员：可切换租户 + 成员停用但租户启用的租户都显示切换按钮
    expect(screen.getAllByRole('button', { name: '切换租户' })).toHaveLength(2);
    const disabledMemberRow = screen.getByRole('row', { name: /成员停用租户/ });
    expect(within(disabledMemberRow).getByRole('button', { name: '切换租户' })).toBeInTheDocument();
  });

  it('切换允许的租户后调用接口并刷新页面', async () => {
    renderPage();
    const targetRow = await screen.findByRole('row', { name: /可切换租户/ });
    const button = within(targetRow).getByRole('button', { name: '切换租户' });

    fireEvent.click(button);

    await waitFor(() => {
      expect(mocks.switchTenant).toHaveBeenCalledWith(2);
      expect(window.location.reload).toHaveBeenCalled();
    });
  });

  it('系统管理员可返回管理后台并刷新页面', async () => {
    renderPage();
    const button = await screen.findByRole('button', { name: '返回管理后台' });

    fireEvent.click(button);

    await waitFor(() => {
      expect(mocks.switchTenant).toHaveBeenCalledWith(0);
      expect(window.location.reload).toHaveBeenCalled();
    });
  });

  it('普通用户不可切换成员停用但租户启用的关系', async () => {
    mocks.fetchTenantMemberships.mockResolvedValue(buildPayload(1, false));
    renderPage();

    expect(await screen.findByText('成员停用租户')).toBeInTheDocument();
    const disabledMemberRow = screen.getByRole('row', { name: /成员停用租户/ });
    expect(within(disabledMemberRow).queryByRole('button', { name: '切换租户' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '切换租户' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '返回管理后台' })).not.toBeInTheDocument();
  });

  it('切换 HTTP 400 时显示服务端业务 message，不显示状态码', async () => {
    mocks.switchTenant.mockRejectedValueOnce({
      isAxiosError: true,
      message: 'Request failed with status code 400',
      response: { status: 400, data: { code: 400, message: '该租户已停用' } },
    });
    renderPage();
    const targetRow = await screen.findByRole('row', { name: /可切换租户/ });
    const button = within(targetRow).getByRole('button', { name: '切换租户' });

    fireEvent.click(button);

    expect(await screen.findByText('该租户已停用')).toBeInTheDocument();
    expect(screen.queryByText(/Request failed with status code 400/)).not.toBeInTheDocument();
    expect(window.location.reload).not.toHaveBeenCalled();
  });

  it('当前处于管理后台时展示提示而不是返回按钮', async () => {
    mocks.fetchTenantMemberships.mockResolvedValue(buildPayload(0));
    renderPage();

    expect(await screen.findByText('当前处于系统管理后台')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '返回管理后台' })).not.toBeInTheDocument();
  });

  it('无成员关系时展示空态', async () => {
    mocks.fetchTenantMemberships.mockResolvedValue({
      enableTenant: true,
      currentTenantId: 0,
      isSystemAdmin: false,
      items: [],
    });
    renderPage();

    expect(await screen.findByText('你还没有加入任何租户。')).toBeInTheDocument();
  });

  it('多租户未开启时展示明确提示', async () => {
    mocks.fetchTenantMemberships.mockResolvedValue({
      enableTenant: false,
      currentTenantId: 0,
      isSystemAdmin: false,
      items: [],
    });
    renderPage();

    expect(await screen.findByText('当前系统未启用多租户')).toBeInTheDocument();
  });

  it('加载中展示加载状态', async () => {
    mocks.fetchTenantMemberships.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(await screen.findByText('加载中')).toBeInTheDocument();
  });

  it('加载失败展示错误与重试，重试成功后渲染列表', async () => {
    mocks.fetchTenantMemberships
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(buildPayload());
    renderPage();

    expect(await screen.findByText('加载租户失败')).toBeInTheDocument();
    expect(screen.getByText('network down')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));

    expect(await screen.findByText('测试租户')).toBeInTheDocument();
    expect(mocks.fetchTenantMemberships).toHaveBeenCalledTimes(2);
  });

  it('返回个人中心按钮跳转 /profile', async () => {
    renderPage();
    await screen.findByText('测试租户');

    fireEvent.click(screen.getByRole('button', { name: /返回个人中心/ }));

    expect(await screen.findByText('个人中心页')).toBeInTheDocument();
  });
});
