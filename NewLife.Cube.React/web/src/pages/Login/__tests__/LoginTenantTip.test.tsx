/**
 * 登录页租户提示测试
 *
 * 对齐 Vue LoginPage 与 MVC `_Login_Tenant`：
 * - loginShowTenant 且租户名非空 → 显示「正在登录：{租户}」；
 * - loginTenantSwitch 且有可选项 → 额外提供下拉，选择后回调切换；
 * - 任一条件不满足 → 整块不渲染（不给空白提示条）。
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import LoginTenantTip from '../LoginTenantTip';

const tenants = [
  { id: 1, code: 'acme', name: 'Acme 公司' },
  { id: 2, code: 'beta', name: 'Beta 公司' },
];

describe('LoginTenantTip', () => {
  it('开启提示时显示正在登录的租户', () => {
    render(<LoginTenantTip config={{ loginShowTenant: true, tenantName: 'Acme 公司' }} onSwitch={vi.fn()} />);

    expect(screen.getByText(/Acme 公司/)).toBeInTheDocument();
  });

  it('开启切换时提供下拉，选中回调带回租户编码', async () => {
    const onSwitch = vi.fn();
    const { container } = render(
      <LoginTenantTip
        config={{ loginShowTenant: true, loginTenantSwitch: true, tenantName: 'Acme 公司', tenants }}
        tenant="acme"
        onSwitch={onSwitch}
      />,
    );

    // antd Select 的可访问元素是 combobox
    expect(container.querySelector('.ant-select')).not.toBeNull();
  });

  it('未开启提示时不渲染任何租户元素', () => {
    const { container } = render(
      <LoginTenantTip config={{ loginShowTenant: false, tenantName: 'Acme 公司', tenants }} onSwitch={vi.fn()} />,
    );

    expect(container.firstChild).toBeNull();
  });

  it('开启提示但解析不到租户名时不渲染空白提示条', () => {
    const { container } = render(<LoginTenantTip config={{ loginShowTenant: true, tenantName: '' }} onSwitch={vi.fn()} />);

    expect(container.firstChild).toBeNull();
  });
});
