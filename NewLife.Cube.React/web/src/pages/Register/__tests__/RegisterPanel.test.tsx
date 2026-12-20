/**
 * 注册面板：后端密码策略实时校验、关闭策略、待激活 targets/channels 保留与重发。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import type { LoginConfig } from '@newlifex/cube';
import RegisterPanel from '@/pages/Login/RegisterPanel';

const h = vi.hoisted(() => ({
  register: vi.fn(),
  sendCode: vi.fn(),
  sendActivateCode: vi.fn(),
  setToken: vi.fn(),
  getToken: vi.fn(),
  navigate: vi.fn(),
  fetchUserInfo: vi.fn(),
  fetchMenus: vi.fn(),
  setFlatMenus: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock('@/api', () => ({
  api: {
    user: {
      register: h.register,
      sendCode: h.sendCode,
      sendActivateCode: h.sendActivateCode,
    },
    tokenManager: { getToken: h.getToken, setToken: h.setToken },
  },
}));
vi.mock('@/stores/user', () => ({
  useUserStore: {
    getState: () => ({ fetchUserInfo: h.fetchUserInfo, fetchMenus: h.fetchMenus }),
  },
}));
vi.mock('@/stores/menu', () => ({
  useMenuStore: { getState: () => ({ setFlatMenus: h.setFlatMenus }) },
}));
vi.mock('@/hooks/useLoginConfig', () => ({
  useCaptcha: () => ({ captcha: null, refresh: h.refresh }),
}));
vi.mock('@/configure', () => ({
  getConfig: () => ({ auth: { redirectKey: 'redirect', loginPageUrl: '/login' } }),
}));
vi.mock('react-router-dom', () => ({
  useNavigate: () => h.navigate,
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

const COMPLEX_POLICY = '^(?=.*\\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[^0-9a-zA-Z]).{8,}$';

function buildConfig(security: Record<string, unknown> = {}): LoginConfig {
  return {
    register: { enabled: true, password: true, sms: true, mail: true },
    security: security as LoginConfig['security'],
    oauth: [],
  };
}

function renderPanel(config: LoginConfig) {
  const onBack = vi.fn();
  render(
    <AntApp>
      <RegisterPanel config={config} onBack={onBack} />
    </AntApp>,
  );
  return { onBack };
}

function fillPasswords(password: string, confirm = password, username = 'alice') {
  if (screen.queryByPlaceholderText('请输入用户名')) {
    fireEvent.change(screen.getByPlaceholderText('请输入用户名'), { target: { value: username } });
  }
  fireEvent.change(screen.getByPlaceholderText('请输入密码'), { target: { value: password } });
  fireEvent.change(screen.getByPlaceholderText('请再次输入密码'), { target: { value: confirm } });
}

function submitRegister() {
  fireEvent.click(screen.getByRole('button', { name: /^注\s*册$/ }));
}

describe('RegisterPanel 密码策略与待激活', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getToken.mockReturnValue(null);
    h.fetchUserInfo.mockResolvedValue({});
    h.fetchMenus.mockResolvedValue([]);
    h.register.mockResolvedValue({
      code: 0,
      data: {
        pendingActivation: true,
        accessToken: '',
        channels: ['sms', 'mail'],
        targets: ['13800138000', 'a***@example.com'],
      },
    });
    h.sendActivateCode.mockResolvedValue({
      code: 0,
      message: 'ok',
      data: { target: '138****8000' },
    });
  });

  it('实时展示后端规则，弱密码按首条未满足规则阻止提交', async () => {
    renderPanel(buildConfig({ passwordComplexity: true, passwordStrength: COMPLEX_POLICY }));
    fillPasswords('12345678');

    const hints = await screen.findByTestId('register-password-rules');
    expect(within(hints).getByText(/至少包含 1 个数字/)).toBeInTheDocument();
    expect(within(hints).getByText(/至少包含 1 个小写字母/)).toBeInTheDocument();
    expect(within(hints).getByText(/至少包含 1 个大写字母/)).toBeInTheDocument();
    expect(within(hints).getByText(/至少包含 1 个特殊字符/)).toBeInTheDocument();
    expect(within(hints).getByText(/至少 8 位/)).toBeInTheDocument();
    expect(hints.querySelectorAll('.cube-auth-password-rule-ok')).toHaveLength(2);

    submitRegister();
    expect(
      await screen.findByText('密码不符合要求：至少包含 1 个小写字母'),
    ).toBeInTheDocument();
    expect(h.register).not.toHaveBeenCalled();
  });

  it('满足策略后提交完整密码与确认密码，强密码实时全部命中', async () => {
    renderPanel(buildConfig({ passwordComplexity: true, passwordStrength: COMPLEX_POLICY }));
    fillPasswords('Abcd123!');

    const hints = await screen.findByTestId('register-password-rules');
    expect(hints.querySelectorAll('.cube-auth-password-rule-ok')).toHaveLength(5);
    submitRegister();

    await waitFor(() => expect(h.register).toHaveBeenCalledTimes(1));
    expect(h.register).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'alice',
        password: 'Abcd123!',
        confirmPassword: 'Abcd123!',
        category: '',
      }),
    );
    expect(await screen.findByText(/a\*\*\*@example\.com/)).toBeInTheDocument();
  });

  it('passwordComplexity=false 时隐藏规则并允许无复杂度弱密码提交', async () => {
    renderPanel(buildConfig({ passwordComplexity: false, passwordStrength: COMPLEX_POLICY }));
    fillPasswords('abc');

    expect(screen.queryByTestId('register-password-rules')).toBeNull();
    submitRegister();
    await waitFor(() => expect(h.register).toHaveBeenCalledTimes(1));
  });

  it('待激活保留服务器 targets/channels，重发取首个目标并按渠道反馈', async () => {
    renderPanel(buildConfig({ passwordComplexity: false }));
    fillPasswords('abc');
    submitRegister();

    expect(await screen.findByText(/13800138000, a\*\*\*@example\.com/)).toBeInTheDocument();
    expect(screen.getByText(/发送渠道：短信 \/ 邮件/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '重新发送' }));
    await waitFor(() =>
      expect(h.sendActivateCode).toHaveBeenCalledWith('Sms', '13800138000'),
    );
    expect(await screen.findByText('已发送至 138****8000')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '去激活' }));
    expect(h.navigate).toHaveBeenCalledWith('/activate?account=13800138000');
  });

  it('无 targets 时降级当前账号，重发失败提示且保留待激活界面', async () => {
    h.register.mockResolvedValue({
      code: 0,
      data: { pendingActivation: true, accessToken: '', channels: [], targets: [] },
    });
    h.sendActivateCode.mockRejectedValue(new Error('发送频率受限'));
    const config: LoginConfig = { register: { enabled: true, password: true }, security: {}, oauth: [] };
    renderPanel(config);
    fillPasswords('Abcd123!');
    submitRegister();

    expect(await screen.findByText('待激活账号：alice')).toBeInTheDocument();
    expect(screen.getByText(/发送渠道：邮件/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重新发送' }));

    await waitFor(() =>
      expect(h.sendActivateCode).toHaveBeenCalledWith('Mail', 'alice'),
    );
    expect(await screen.findByText('发送频率受限')).toBeInTheDocument();
    expect(screen.getByText('待激活账号：alice')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /重新发送/ })).toBeEnabled());
  });
});
