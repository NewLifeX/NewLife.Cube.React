/**
 * 账号激活页：链接激活严格判定、失败回退、账号/渠道预填与验证码激活。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ActivatePage from '../index';

const h = vi.hoisted(() => ({
  activateByLink: vi.fn(),
  activateByCode: vi.fn(),
  sendCode: vi.fn(),
}));

vi.mock('@/api', () => ({
  api: {
    user: {
      activateByLink: h.activateByLink,
      activateByCode: h.activateByCode,
      sendCode: h.sendCode,
    },
  },
}));
vi.mock('@/components/auth/AuthLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

function renderAt(url: string) {
  return render(
    <AntApp>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/activate" element={<ActivatePage />} />
          <Route path="/login" element={<div>login-page-marker</div>} />
        </Routes>
      </MemoryRouter>
    </AntApp>,
  );
}

describe('ActivatePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.activateByLink.mockResolvedValue({ code: 0, data: { activated: false }, message: '激活链接已失效' });
    h.activateByCode.mockResolvedValue({ code: 0, data: { activated: false }, message: '验证码错误或已过期' });
    h.sendCode.mockResolvedValue({ code: 0, data: 1 });
  });

  it('链接返回 code=0 但 activated=false 不成功，保留预填手机号/短信渠道并可继续验证码激活', async () => {
    renderAt('/activate?token=tok-1&account=13800138000');

    await waitFor(() => expect(h.activateByLink).toHaveBeenCalledWith('tok-1', '13800138000'));
    expect(await screen.findByText('激活链接已失效')).toBeInTheDocument();
    expect(screen.queryByText('您的账号已激活，现在可以登录了')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('13800138000')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '手机激活' })).toBeChecked();

    h.activateByCode.mockResolvedValue({ code: 0, data: { activated: true } });
    fireEvent.change(screen.getByPlaceholderText('验证码'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /^激\s*活$/ }));

    await waitFor(() =>
      expect(h.activateByCode).toHaveBeenCalledWith({
        channel: 'Sms',
        account: '13800138000',
        code: '123456',
      }),
    );
    expect(await screen.findByText('您的账号已激活，现在可以登录了')).toBeInTheDocument();
  });

  it('仅带 account 时预填邮箱并自动选中邮件渠道，code=0+activated=false 仍停留表单', async () => {
    renderAt('/activate?account=alice%40example.com');

    expect(screen.getByDisplayValue('alice@example.com')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '邮箱激活' })).toBeChecked();
    expect(h.activateByLink).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('验证码'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: /^激\s*活$/ }));

    expect(await screen.findByText('验证码错误或已过期')).toBeInTheDocument();
    expect(screen.queryByText('您的账号已激活，现在可以登录了')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('alice@example.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('654321')).toBeInTheDocument();
  });

  it('链接与验证码接口拒绝时展示服务端原因，表单与输入值保留可重试', async () => {
    h.activateByLink.mockRejectedValue(new Error('激活令牌已过期'));
    h.activateByCode.mockRejectedValue(new Error('验证码不匹配'));
    renderAt('/activate?token=expired&account=alice%40example.com');

    expect(await screen.findByText('激活令牌已过期')).toBeInTheDocument();
    expect(screen.getByText('您也可以在下方输入验证码完成激活')).toBeInTheDocument();
    expect(screen.getByDisplayValue('alice@example.com')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('验证码'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: /^激\s*活$/ }));
    expect(await screen.findByText('验证码不匹配')).toBeInTheDocument();
    expect(screen.queryByText('您的账号已激活，现在可以登录了')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('000000')).toBeInTheDocument();
  });
});
