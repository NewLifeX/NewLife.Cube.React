/**
 * 个人中心租户摘要单测
 *
 * 覆盖：多租户关闭不请求不渲染；开启时展示全部加入租户（含停用项）与查看全部入口。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import TenantSummary from '../TenantSummary';

const mocks = vi.hoisted(() => ({
  fetchTenantMemberships: vi.fn(),
}));

vi.mock('@/api/tenants', () => mocks);

function renderSummary(enabled = true) {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<TenantSummary enabled={enabled} />} />
        <Route path="/profile/tenants" element={<div>我的租户页面</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('TenantSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchTenantMemberships.mockResolvedValue({
      enableTenant: true,
      currentTenantId: 1,
      isSystemAdmin: true,
      items: [
        { tenantId: 1, code: 't1', name: '测试租户', enable: true, tenantEnable: true, isCurrent: true, canSwitch: true },
        { tenantId: 2, code: 't2', name: '成员停用租户', enable: false, tenantEnable: true, isCurrent: false, canSwitch: false },
        { tenantId: 3, code: 't3', name: '租户停用租户', enable: true, tenantEnable: false, isCurrent: false, canSwitch: false },
      ],
    });
  });

  it('多租户关闭时不请求也不渲染', () => {
    const { container } = renderSummary(false);

    expect(container).toBeEmptyDOMElement();
    expect(mocks.fetchTenantMemberships).not.toHaveBeenCalled();
  });

  it('展示当前租户与全部加入租户（含停用项）', async () => {
    renderSummary();

    expect((await screen.findAllByText('测试租户')).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/成员停用租户/)).toBeInTheDocument();
    expect(screen.getByText(/租户停用租户/)).toBeInTheDocument();
    expect(screen.getByText('当前租户')).toBeInTheDocument();
    expect(screen.getByText(/成员已停用/)).toBeInTheDocument();
    expect(screen.getByText(/租户已停用/)).toBeInTheDocument();
  });

  it('系统管理员无成员时仍显示当前系统管理后台', async () => {
    mocks.fetchTenantMemberships.mockResolvedValue({
      enableTenant: true,
      currentTenantId: 0,
      isSystemAdmin: true,
      items: [],
    });
    renderSummary();

    expect(await screen.findByText('系统管理后台')).toBeInTheDocument();
    expect(screen.getByText('你还没有加入任何租户。')).toBeInTheDocument();
  });

  it('查看全部跳转我的租户页面', async () => {
    renderSummary();
    await screen.findAllByText('测试租户');

    fireEvent.click(screen.getByRole('button', { name: '查看全部' }));

    expect(await screen.findByText('我的租户页面')).toBeInTheDocument();
  });

  it('加载失败展示错误与重试', async () => {
    mocks.fetchTenantMemberships.mockRejectedValueOnce(new Error('network down'));
    renderSummary();

    expect(await screen.findByText('加载租户失败')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /重\s*试/ })).toBeInTheDocument();
  });
});
