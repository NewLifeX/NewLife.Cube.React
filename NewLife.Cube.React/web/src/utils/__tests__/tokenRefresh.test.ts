/**
 * 令牌自动续期：SSO 片段解析、会话资格、轮换与迟到响应保护。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { defaultConfig } from '@/configure';
import {
  applyLoginSession,
  createTokenRefreshPolicy,
  extractAuthFragment,
  getRefreshGeneration,
  getRefreshToken,
  getRememberLogin,
  isRefreshSessionEligible,
  revokeRefreshSession,
  setRememberLogin,
} from '@/utils/tokenRefresh';
import { CUBE_TOKEN_EVENT } from '@/api/tokenEvents';

describe('extractAuthFragment', () => {
  it('解析 token、refresh_token 与 URL 编码用户名', () => {
    expect(extractAuthFragment('#token=abc&refresh_token=r1&u=stone%2F1')).toEqual({
      token: 'abc',
      refreshToken: 'r1',
      userName: 'stone/1',
    });
  });

  it('兼容旧回跳（无刷新令牌）与路由后片段', () => {
    expect(extractAuthFragment('#token=old')).toEqual({
      token: 'old',
      refreshToken: undefined,
      userName: undefined,
    });
    expect(extractAuthFragment('#/login?token=new&refresh_token=r2&u=admin')?.token).toBe('new');
  });

  it('无令牌或空 hash 返回 null', () => {
    expect(extractAuthFragment('')).toBeNull();
    expect(extractAuthFragment('#foo=bar')).toBeNull();
  });
});

describe('刷新会话资格', () => {
  const originalEnabled = defaultConfig.auth.tokenRefresh?.enabled;

  beforeEach(() => {
    localStorage.clear();
    defaultConfig.auth.tokenRefresh = { enabled: true };
    revokeRefreshSession();
  });

  afterEach(() => {
    defaultConfig.auth.tokenRefresh = { enabled: originalEnabled !== false };
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('勾选记住且响应带刷新令牌时授予资格并保存刷新令牌', () => {
    applyLoginSession({ accessToken: 'a', refreshToken: 'r' }, true, 'stone');
    expect(getRememberLogin()).toBe(true);
    expect(isRefreshSessionEligible()).toBe(true);
    expect(getRefreshToken()).toBe('r');
  });

  it('未勾选、缺刷新令牌或关闭续期时不授予资格', () => {
    applyLoginSession({ accessToken: 'a', refreshToken: 'r' }, false, 'stone');
    expect(isRefreshSessionEligible()).toBe(false);
    expect(getRefreshToken()).toBeNull();
    applyLoginSession({ accessToken: 'a' }, true, 'stone');
    expect(isRefreshSessionEligible()).toBe(false);
    defaultConfig.auth.tokenRefresh = { enabled: false };
    applyLoginSession({ accessToken: 'a', refreshToken: 'r' }, true, 'stone');
    expect(isRefreshSessionEligible()).toBe(false);
  });

  it('取消记住立即撤销资格并令代次前进', () => {
    applyLoginSession({ accessToken: 'a', refreshToken: 'r' }, true, 'stone');
    const generation = getRefreshGeneration();
    setRememberLogin(false);
    expect(isRefreshSessionEligible()).toBe(false);
    expect(getRefreshGeneration()).toBe(generation + 1);
  });

  it('刷新成功轮换访问令牌与刷新令牌并派发令牌事件', async () => {
    applyLoginSession({ accessToken: 'old', refreshToken: 'r1' }, true, 'stone');
    localStorage.setItem('token', 'old');
    const events: Event[] = [];
    const listener = (event: Event) => events.push(event);
    window.addEventListener(CUBE_TOKEN_EVENT, listener);
    const post = vi.spyOn(axios, 'post').mockResolvedValue({
      headers: { 'content-type': 'application/json' },
      data: { code: 0, data: { accessToken: 'new', refreshToken: 'r2' } },
    } as never);
    const policy = createTokenRefreshPolicy();
    expect(policy.isEnabled()).toBe(true);
    await policy.refresh();
    expect(post).toHaveBeenCalledWith(
      expect.stringContaining('/Auth/Refresh'),
      { refreshToken: 'r1', userName: 'stone' },
      expect.any(Object),
    );
    expect(localStorage.getItem('token')).toBe('new');
    expect(getRefreshToken()).toBe('r2');
    expect(events.length).toBe(1);
    window.removeEventListener(CUBE_TOKEN_EVENT, listener);
  });

  it('刷新返回 code!=0 或没有访问令牌时拒绝，不覆盖原令牌', async () => {
    applyLoginSession({ accessToken: 'old', refreshToken: 'r1' }, true, 'stone');
    localStorage.setItem('token', 'old');
    vi.spyOn(axios, 'post').mockResolvedValue({
      headers: { 'content-type': 'application/json' },
      data: { code: 401, data: null },
    } as never);
    await expect(createTokenRefreshPolicy().refresh()).rejects.toThrow('Invalid refresh response');
    expect(localStorage.getItem('token')).toBe('old');
    expect(getRefreshToken()).toBe('r1');
  });

  it('刷新期间退出/换号：迟到响应不能复活旧登录', async () => {
    applyLoginSession({ accessToken: 'old', refreshToken: 'r1' }, true, 'stone');
    localStorage.setItem('token', 'old');
    let resolvePost: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => {
      resolvePost = resolve;
    });
    vi.spyOn(axios, 'post').mockReturnValue(pending as never);
    const policy = createTokenRefreshPolicy();
    const task = policy.refresh();
    revokeRefreshSession();
    resolvePost({
      headers: { 'content-type': 'application/json' },
      data: { code: 0, data: { accessToken: 'new', refreshToken: 'r2' } },
    });
    await expect(task).rejects.toThrow('Refresh session changed');
    expect(localStorage.getItem('token')).toBe('old');
  });
});
