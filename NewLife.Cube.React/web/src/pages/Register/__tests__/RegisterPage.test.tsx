/**
 * 独立注册页配置加载失败：不能无限转圈，展示错误并提供重试与返回登录。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RegisterPage from '../index';

const h = vi.hoisted(() => ({
  reload: vi.fn(),
  state: {
    config: null as unknown,
    loading: false,
    error: '登录配置加载失败',
    reload: vi.fn(),
  },
}));

vi.mock('@/hooks/useLoginConfig', () => ({
  useLoginConfig: () => h.state,
}));
vi.mock('@/hooks/useSiteConfig', () => ({
  useSiteConfig: () => ({
    config: {
      name: '测试站点',
      loginBackground: 'https://cdn.example.com/bg.png',
      copyright: '<b>NewLife</b>',
    },
  }),
}));
vi.mock('@/components/auth/AuthLayout', () => ({
  default: ({
    children,
    background,
    copyright,
  }: {
    children: React.ReactNode;
    background?: string;
    copyright?: string;
  }) => (
    <div data-testid="auth-layout" data-background={background} data-copyright={copyright}>
      {children}
    </div>
  ),
}));
vi.mock('@/pages/Login/RegisterPanel', () => ({
  default: ({ config }: { config: unknown }) => <div data-testid="register-panel">{config ? 'ready' : 'missing'}</div>,
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/register?tenant=t1']}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<div>login-page-marker</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RegisterPage 配置加载状态', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.reload.mockReset();
    h.state = { config: null, loading: false, error: '登录配置加载失败', reload: h.reload };
  });

  it('配置失败时显示错误与可操作的返回登录，不渲染无限 Spin', () => {
    const { container } = renderPage();

    expect(screen.getByText('登录配置加载失败')).toBeInTheDocument();
    expect(screen.getByTestId('auth-layout')).toHaveAttribute('data-background', 'https://cdn.example.com/bg.png');
    expect(screen.getByTestId('auth-layout')).toHaveAttribute('data-copyright', '<b>NewLife</b>');
    expect(container.querySelector('.ant-spin')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '返回登录' }));
    expect(screen.getByText('login-page-marker')).toBeInTheDocument();
  });

  it('点击重试重新加载配置，空配置+空错误也展示兜底提示', () => {
    h.state = { config: null, loading: false, error: '', reload: h.reload };
    renderPage();

    expect(screen.getByText('登录配置加载失败')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    expect(h.reload).toHaveBeenCalledTimes(1);
  });

  it('配置成功后渲染注册表单并透传错误提示', () => {
    h.state = {
      config: { register: { enabled: true, password: true }, security: {}, oauth: [] },
      loading: false,
      error: '次级错误',
      reload: h.reload,
    };
    renderPage();

    expect(screen.getByTestId('register-panel')).toHaveTextContent('ready');
    expect(screen.getByText('次级错误')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /重\s*试/ })).not.toBeInTheDocument();
  });
});
