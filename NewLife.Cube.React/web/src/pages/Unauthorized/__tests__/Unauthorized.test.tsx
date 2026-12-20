/**
 * 未授权页（403）多租户提示测试
 *
 * 对齐 MVC 授权层与 Vue PageUnauthorized：
 * - TenantDeniedTip 开启时显示当前租户名，便于区分"权限不足"与"进错租户"；
 * - 关闭提示时**仍要保留切换入口**，否则用户失去换到有权限租户的唯一出口。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import UnauthorizedPage from '../index';

const mockUserInfo = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('@/stores/user', () => ({
  useUserInfo: () => mockUserInfo.current,
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/403']}>
      <Routes>
        <Route path="/403" element={<UnauthorizedPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('UnauthorizedPage 多租户提示', () => {
  beforeEach(() => {
    mockUserInfo.current = undefined;
  });

  it('TenantDeniedTip 开启时显示当前租户与切换入口', () => {
    mockUserInfo.current = {
      tenantId: 2,
      tenantName: '测试租户',
      tenantDeniedTip: true,
      enableTenant: true,
      tenants: [{ id: 1, name: '另一个租户' }],
    };

    renderPage();

    expect(screen.getByText(/测试租户/)).toBeInTheDocument();
    expect(screen.getByText('切换租户')).toBeInTheDocument();
  });

  it('TenantDeniedTip 关闭时不显示租户名，但切换入口仍在', () => {
    mockUserInfo.current = {
      tenantId: 2,
      tenantName: '测试租户',
      tenantDeniedTip: false,
      enableTenant: true,
      tenants: [{ id: 1, name: '另一个租户' }],
    };

    renderPage();

    expect(screen.queryByText(/测试租户/)).not.toBeInTheDocument();
    // 关键：提示关掉不能让用户失去换租户的出口
    expect(screen.getByText('切换租户')).toBeInTheDocument();
  });

  it('关闭多租户（无租户上下文）时不显示任何租户元素', () => {
    mockUserInfo.current = { tenantId: 0, tenantName: undefined, enableTenant: false, tenants: [] };

    renderPage();

    expect(screen.queryByText('切换租户')).not.toBeInTheDocument();
    expect(screen.getByText('返回首页')).toBeInTheDocument();
  });
});
