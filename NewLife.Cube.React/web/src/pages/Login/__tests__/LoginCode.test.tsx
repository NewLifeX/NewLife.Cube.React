/**
 * 短信/邮箱验证码登录：发送入口、账号格式、发送中/成功/失败反馈、图形码依赖与模式切换竞态。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import LoginPage from '../index';

const h = vi.hoisted(() => ({
  login: vi.fn(),
  loginByCode: vi.fn(),
  mfaVerify: vi.fn(),
  sendCode: vi.fn(),
  sendActivateCode: vi.fn(),
  setToken: vi.fn(),
  navigate: vi.fn(),
  refresh: vi.fn(),
  config: null as null | Record<string, unknown>,
  captcha: null as null | { captchaId: string; image: string },
}));

vi.mock('@/stores/user', () => ({
  useUserStore: {
    getState: () => ({ login: h.login, loginByCode: h.loginByCode }),
  },
}));
vi.mock('@/stores/menu', () => ({ useMenuStore: { getState: () => ({}) } }));
vi.mock('@/api', () => ({
  api: {
    user: {
      mfaVerify: h.mfaVerify,
      sendCode: h.sendCode,
      sendActivateCode: h.sendActivateCode,
    },
    tokenManager: { setToken: h.setToken },
  },
}));
vi.mock('@/hooks/useLoginConfig', () => ({
  useLoginConfig: () => ({ config: h.config, loading: false, error: null }),
  useCaptcha: () => ({ captcha: h.captcha, refresh: h.refresh }),
}));
vi.mock('@/hooks/useSiteConfig', () => ({
  useSiteConfig: () => ({ config: { name: '魔方' } }),
}));
vi.mock('@/configure', () => ({
  getConfig: () => ({ auth: { redirectKey: 'redirect' }, base: { title: '魔方' } }),
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => h.navigate,
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));
vi.mock('@/components/auth/AuthLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/pages/Login/RegisterPanel', () => ({ default: () => null }));

function renderLogin() {
  return render(
    <AntApp>
      <LoginPage />
    </AntApp>,
  );
}

async function switchTo(label: '短信登录' | '邮箱登录') {
  fireEvent.click(screen.getByText(label));
  await screen.findByPlaceholderText(label === '短信登录' ? '手机号' : '邮箱');
}

describe('登录页验证码发送入口', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.config = {
      login: { password: true, sms: true, mail: true, captcha: false, sendCode: false },
      security: {},
      oauth: [],
    };
    h.captcha = null;
  });

  it('短信发码中禁用按钮防重，成功调用 login 动作并反馈', async () => {
    let resolveSend: ((value: unknown) => void) | undefined;
    h.sendCode.mockReturnValue(
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
    );
    renderLogin();
    await switchTo('短信登录');
    fireEvent.change(screen.getByPlaceholderText('手机号'), { target: { value: '13800138000' } });

    fireEvent.click(screen.getByRole('button', { name: /发送验证码/ }));

    await waitFor(() => expect(h.sendCode).toHaveBeenCalledTimes(1));
    expect(h.sendCode).toHaveBeenCalledWith({
      channel: 'Sms',
      username: '13800138000',
      action: 'login',
    });
    expect(screen.getByRole('button', { name: /发送中/ })).toBeDisabled();

    await act(async () => {
      resolveSend?.({ code: 0, data: 1 });
    });
    expect(await screen.findByText('验证码已发送')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /发送验证码/ })).toBeEnabled());
  });

  it('邮箱格式非法时不发请求，格式有效后以 Mail 渠道发送', async () => {
    h.sendCode.mockResolvedValue({ code: 0, data: 1 });
    renderLogin();
    await switchTo('邮箱登录');
    const input = screen.getByPlaceholderText('邮箱');

    fireEvent.change(input, { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: /发送验证码/ }));
    expect(await screen.findByText('邮箱格式不正确')).toBeInTheDocument();
    expect(h.sendCode).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'alice@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /发送验证码/ }));
    await waitFor(() =>
      expect(h.sendCode).toHaveBeenCalledWith({
        channel: 'Mail',
        username: 'alice@example.com',
        action: 'login',
      }),
    );
  });

  it('手机号格式非法时拦截发码请求', async () => {
    renderLogin();
    await switchTo('短信登录');
    fireEvent.change(screen.getByPlaceholderText('手机号'), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /发送验证码/ }));

    expect((await screen.findAllByText('手机号格式不正确')).length).toBeGreaterThan(0);
    expect(h.sendCode).not.toHaveBeenCalled();
  });

  it('login.sendCode=true 时要求图形验证码，失败提示并刷新图形码', async () => {
    h.config = {
      login: { password: true, sms: true, mail: true, captcha: false, sendCode: true },
      security: {},
      oauth: [],
    };
    h.captcha = { captchaId: 'cid-1', image: '<svg></svg>' };
    h.sendCode.mockRejectedValue(new Error('发送过于频繁'));
    renderLogin();
    await switchTo('短信登录');
    fireEvent.change(screen.getByPlaceholderText('手机号'), { target: { value: '13800138000' } });

    fireEvent.click(screen.getByRole('button', { name: /发送验证码/ }));
    expect((await screen.findAllByText('请输入图形验证码')).length).toBeGreaterThan(0);
    expect(h.sendCode).not.toHaveBeenCalled();

    const captchaInput = screen.getByPlaceholderText('图形验证码');
    fireEvent.change(captchaInput, { target: { value: '7' } });
    h.refresh.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /发送验证码/ }));

    await waitFor(() =>
      expect(h.sendCode).toHaveBeenCalledWith({
        channel: 'Sms',
        username: '13800138000',
        action: 'login',
        captchaId: 'cid-1',
        captchaCode: '7',
      }),
    );
    expect(await screen.findByText('发送过于频繁')).toBeInTheDocument();
    expect(h.refresh).toHaveBeenCalled();
    await waitFor(() => expect(captchaInput).toHaveValue(''));
  });

  it('切换登录方式后丢弃旧发码请求结果且恢复可发送状态', async () => {
    let resolveSend: ((value: unknown) => void) | undefined;
    h.sendCode.mockReturnValue(
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
    );
    renderLogin();
    await switchTo('短信登录');
    fireEvent.change(screen.getByPlaceholderText('手机号'), { target: { value: '13800138000' } });
    fireEvent.click(screen.getByRole('button', { name: /发送验证码/ }));
    await waitFor(() => expect(h.sendCode).toHaveBeenCalledTimes(1));

    await switchTo('邮箱登录');
    expect(screen.getByRole('button', { name: /发送验证码/ })).toBeEnabled();
    await act(async () => {
      resolveSend?.({ code: 0, data: 1 });
    });
    expect(screen.queryByText('验证码已发送')).not.toBeInTheDocument();
  });

  it('邮箱验证码登录沿用 loginByCode 并携带 login 分类', async () => {
    h.loginByCode.mockResolvedValue({ code: 0, data: { accessToken: 'access-code' }, message: 'ok' });
    renderLogin();
    await switchTo('邮箱登录');
    fireEvent.change(screen.getByPlaceholderText('邮箱'), { target: { value: 'alice@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('验证码'), { target: { value: ' 123456 ' } });
    fireEvent.click(screen.getByRole('button', { name: /^登\s*录$/ }));

    await waitFor(() =>
      expect(h.loginByCode).toHaveBeenCalledWith('alice@example.com', '123456', 'mail', undefined, undefined),
    );
    expect(h.navigate).toHaveBeenCalledWith('/', { replace: true });
  });
});
