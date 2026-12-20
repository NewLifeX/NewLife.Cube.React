/**
 * 未授权状态页：401/403 双模式、配置登录页、安全 redirect、所需权限、trace 复制与租户出口。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import UnauthorizedPage from '../index';

const h = vi.hoisted(() => ({
  userInfo: undefined as unknown,
  config: { auth: { loginPageUrl: '/sso-login', redirectKey: 'r' } },
}));

vi.mock('@/stores/user', () => ({
  useUserInfo: () => h.userInfo,
}));
vi.mock('@/configure', () => ({
  getConfig: () => h.config,
}));

function LoginEcho() {
  const location = useLocation();
  const [params] = useSearchParams();
  return (
    <div data-testid="login-echo">
      {location.pathname}|{params.get('redirect')}
    </div>
  );
}

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        <Route path="/sso-login" element={<LoginEcho />} />
        <Route path="/" element={<div>home-page-marker</div>} />
        <Route path="/profile/tenants" element={<div>tenants-page-marker</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('UnauthorizedPage 401/403 双模式', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.userInfo = undefined;
    h.config = { auth: { loginPageUrl: '/sso-login', redirectKey: 'r' } };
  });

  it('默认 401：显示 redirect 提示，并使用配置 loginPageUrl 安全回跳', () => {
    renderAt('/unauthorized?redirect=%2Forders%2F42%3Ftab%3D1');

    expect(screen.getByText('401')).toBeInTheDocument();
    expect(screen.getByText('登录已失效')).toBeInTheDocument();
    expect(screen.getByText('重新登录后会回到刚才访问的页面。')).toBeInTheDocument();
    expect(screen.queryByText('403')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '返回工作台' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '返回首页' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '重新登录' }));
    expect(screen.getByTestId('login-echo')).toHaveTextContent('/sso-login|/orders/42?tab=1');
  });

  it.each(['status=403', 'code=403'])(
    '?%s 进入 403：展示所需权限与返回工作台，不显示登录按钮',
    (flag) => {
      renderAt(
        `/unauthorized?${flag}&permission=${encodeURIComponent('  AuditLog:View  ')}&traceId=TRACE-403`,
      );

      expect(screen.getByText('403')).toBeInTheDocument();
      expect(screen.getByText('你没有访问这个页面的权限')).toBeInTheDocument();
      expect(screen.getByTestId('forbidden-permission')).toHaveTextContent('AuditLog:View');
      expect(screen.getByText('TRACE-403')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '重新登录' })).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: '返回工作台' }));
      expect(screen.getByText('home-page-marker')).toBeInTheDocument();
    },
  );

  it('403 所需权限去除首尾空白并截断到 120 字符', () => {
    const permission = 'x'.repeat(160);
    renderAt(`/unauthorized?status=403&permission=${'%20'}${permission}${'%20'}`);
    const node = screen.getByTestId('forbidden-permission');
    expect(node).toHaveTextContent('x'.repeat(120));
    expect(node).not.toHaveTextContent('x'.repeat(121));
  });

  it.each(['https://evil.example/phish', '//evil.example/x', '/\\evil.example/x'])(
    '恶意 redirect 不跳出站：%s',
    (redirect) => {
      renderAt(`/unauthorized?redirect=${encodeURIComponent(redirect)}`);
      fireEvent.click(screen.getByRole('button', { name: '重新登录' }));
      expect(screen.getByTestId('login-echo')).toHaveTextContent('/sso-login|/');
    },
  );

  it('真实错误编号可复制并反馈，无编号时不渲染复制块', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderAt('/unauthorized?errorCode=ERR-77');

    expect(screen.getByText('ERR-77')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('state-copy-code'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ERR-77'));
    expect(await screen.findByText('已复制错误编号')).toBeInTheDocument();
  });

  it('无真实编号时不显示复制块；复制失败给出失败反馈', async () => {
    const { unmount } = renderAt('/unauthorized');
    expect(screen.queryByTestId('state-copy-code')).not.toBeInTheDocument();
    unmount();

    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    Object.defineProperty(document, 'execCommand', { configurable: true, value: vi.fn().mockReturnValue(false) });
    renderAt('/unauthorized?traceId=TRACE-FAIL');
    fireEvent.click(screen.getByTestId('state-copy-code'));
    expect(await screen.findByText('复制失败，请手动复制')).toBeInTheDocument();
  });

  it('enableTenant=true 时即使 tenants 为空也提供我的租户出口；关闭时即使有列表也不提供', () => {
    h.userInfo = { tenantId: 0, tenantName: '隐藏租户', enableTenant: true, tenants: [] };
    const first = renderAt('/unauthorized?status=403');
    expect(screen.queryByText(/隐藏租户/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '切换租户' }));
    expect(screen.getByText('tenants-page-marker')).toBeInTheDocument();
    first.unmount();

    h.userInfo = { tenantId: 2, enableTenant: false, tenants: [{ id: 2, name: '租户甲' }] };
    renderAt('/unauthorized');
    expect(screen.queryByRole('button', { name: '切换租户' })).not.toBeInTheDocument();
  });
});
