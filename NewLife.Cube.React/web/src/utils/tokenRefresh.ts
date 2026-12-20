/**
 * 令牌自动续期（对齐最新 Vue 皮肤 utils/tokenRefresh.ts）
 *
 * - 只有开启 tokenRefresh 且本次成功登录/SSO 授予了刷新会话资格才允许续期
 * - 刷新令牌轮换；退出/换号/取消记住后，迟到响应不能复活旧登录
 * - 续期请求走独立 axios，不递归进入共享 API 的 401 重试
 */
import axios from 'axios';
import type { TokenRefreshOptions } from '@newlifex/cube';
import { getConfig } from '@/configure';
import { getCurrentLanguage } from '@/i18n';
import { getTenantHeaders } from '@/api/tenantHeader';
import { CUBE_TOKEN_EVENT, REFRESH_TOKEN_KEY, TOKEN_STORAGE_KEY } from '@/api/tokenEvents';

const preferenceKey = 'cube.rememberLogin';
const eligibleKey = 'cube.tokenRefreshEligible';
const userKey = 'cube.tokenRefreshUser';
let generation = 0;

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 隐私模式/禁用存储：仅影响续期资格，不打断登录
  }
}

/** 是否勾选“保存密码”（跨会话保留偏好） */
export const getRememberLogin = (): boolean => readStorage(preferenceKey) === 'true';

/** 保存记住登录偏好；取消时立即撤销本次刷新资格 */
export function setRememberLogin(remember: boolean): void {
  writeStorage(preferenceKey, String(remember));
  if (!remember) revokeRefreshSession();
}

/** 撤销刷新会话资格并令旧刷新请求失效 */
export function revokeRefreshSession(): void {
  generation++;
  writeStorage(eligibleKey, null);
  writeStorage(userKey, null);
}

/** 成功登录后授予刷新资格；未勾选记住、或未开启续期时不授予 */
export function rememberLoginSession(remember: boolean, userName?: string): void {
  setRememberLogin(remember);
  if (remember) {
    writeStorage(eligibleKey, 'true');
    if (userName) writeStorage(userKey, userName);
  }
}

/** 当前刷新会话绑定的用户名 */
export const getRefreshUserName = (): string | null => readStorage(userKey);

/** 当前会话是否具备刷新资格 */
export const isRefreshSessionEligible = (): boolean =>
  getRememberLogin() && readStorage(eligibleKey) === 'true';

/** 会话代次：任何登录/退出操作都会递增 */
export const getRefreshGeneration = (): number => generation;

/** 读取刷新令牌 */
export const getRefreshToken = (): string | null => readStorage(REFRESH_TOKEN_KEY);

/** 保存轮换后的刷新令牌 */
export function setRefreshToken(token: string | null): void {
  writeStorage(REFRESH_TOKEN_KEY, token);
}

/** 清除刷新令牌 */
export function removeRefreshToken(): void {
  writeStorage(REFRESH_TOKEN_KEY, null);
}

/**
 * 保存一次成功登录的刷新会话。
 *
 * @param data 登录/注册/MFA 返回数据
 * @param remember 是否勾选保存密码（SSO 回调可传 true）
 * @param username 登录账号（Refresh 请求要求 userName）
 */
export function applyLoginSession(
  data: { accessToken?: string; refreshToken?: string } | null | undefined,
  remember: boolean,
  username?: string,
): void {
  if (!data?.accessToken) return;
  const enabled = getConfig().auth.tokenRefresh?.enabled === true;
  if (enabled && remember && data.refreshToken && username) {
    setRefreshToken(data.refreshToken);
    rememberLoginSession(true, username);
  } else {
    removeRefreshToken();
    revokeRefreshSession();
    if (!remember) setRememberLogin(false);
  }
}

/**
 * 从 SSO 回跳 hash 中解析访问令牌、刷新令牌与用户名。
 *
 * 支持 `#token=...&refresh_token=...&u=...` 与路由后的同形片段；无令牌返回 null。
 *
 * @param hash window.location.hash
 * @returns 解析出的凭据或 null
 */
export function extractAuthFragment(hash: string): {
  token: string;
  refreshToken?: string;
  userName?: string;
} | null {
  if (!hash) return null;
  const fragment = hash.slice(hash.lastIndexOf('#') + 1);
  const query = fragment.includes('?') ? fragment.slice(fragment.indexOf('?') + 1) : fragment;
  const params = new URLSearchParams(query);
  const token = params.get('token');
  if (!token) return null;
  return {
    token,
    refreshToken: params.get('refresh_token') || undefined,
    userName: params.get('u') || undefined,
  };
}

/**
 * 创建共享 API 客户端使用的刷新策略。
 *
 * @returns TokenRefreshOptions
 */
export function createTokenRefreshPolicy(): TokenRefreshOptions {
  return {
    isEnabled: () =>
      getConfig().auth.tokenRefresh?.enabled === true &&
      isRefreshSessionEligible() &&
      !!getRefreshToken() &&
      !!getRefreshUserName(),
    getSessionKey: getRefreshGeneration,
    async refresh(): Promise<void> {
      const cfg = getConfig();
      const sessionGeneration = getRefreshGeneration();
      const previousToken = readStorage(TOKEN_STORAGE_KEY);
      const refreshToken = getRefreshToken();
      const userName = getRefreshUserName();
      if (!refreshToken || !userName || !isRefreshSessionEligible()) {
        throw new Error('Refresh session unavailable');
      }
      const base = cfg.request.baseUrl.replace(/\/+$/, '').replace(/\/api$/i, '');
      const extra = cfg.request.additionalRequestHeaders;
      const extraHeaders = typeof extra === 'function' ? extra() : extra;
      const response = await axios.post(
        `${base}/Auth/Refresh`,
        { refreshToken, userName },
        {
          timeout: cfg.request.timeout || 10000,
          withCredentials: true,
          headers: { 'Accept-Language': getCurrentLanguage(), ...getTenantHeaders(), ...extraHeaders },
        },
      );
      const body = response.data as { code?: number; data?: Record<string, unknown> } | undefined;
      const data = body?.data;
      const token = data?.accessToken ?? data?.access_token ?? data?.Token;
      const nextRefresh = data?.refreshToken ?? data?.refresh_token ?? data?.RefreshToken;
      if (
        !String(response.headers['content-type'] || '')
          .toLowerCase()
          .includes('json') ||
        body?.code !== 0 ||
        typeof token !== 'string' ||
        !token
      ) {
        throw new Error('Invalid refresh response');
      }
      // 退出、换用户、取消勾选后，迟到结果不能复活旧登录
      if (
        sessionGeneration !== getRefreshGeneration() ||
        previousToken !== readStorage(TOKEN_STORAGE_KEY) ||
        refreshToken !== getRefreshToken() ||
        !isRefreshSessionEligible()
      ) {
        throw new Error('Refresh session changed');
      }
      writeStorage(TOKEN_STORAGE_KEY, token);
      if (typeof nextRefresh === 'string' && nextRefresh) setRefreshToken(nextRefresh);
      window.dispatchEvent(new Event(CUBE_TOKEN_EVENT));
    },
  };
}
