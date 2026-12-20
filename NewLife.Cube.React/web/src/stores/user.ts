/**
 * 用户认证 Store（对齐 Vue 皮肤 stores/user.ts）
 *
 * 基于 @newlifex/cube/zustand 适配器创建，提供：
 * - 登录/登出、用户信息、菜单、权限
 * - 登出时联动清理菜单/标签/重定向
 */
import { useEffect, useState } from 'react';
import { createZustandAuthStore } from '@newlifex/cube/zustand';
import { api, CUBE_TOKEN_EVENT } from '@/api';
import { useMenuStore } from './menu';
import { useTabsStore } from './tabs';
import { getConfig } from '@/configure';
import { applyLoginSession, getRememberLogin } from '@/utils/tokenRefresh';

const authStore = createZustandAuthStore(api);
const baseLogin = authStore.getState().login;

export const useUserStore = authStore;

// 共享 AuthLogic 只保存访问令牌；这里保留完整登录结果以保存刷新令牌与会话资格。
useUserStore.setState({
  login: async (username, password, captchaId, captchaCode, remember) => {
    const res = await baseLogin(username, password, captchaId, captchaCode, remember);
    applyLoginSession(res?.data, !!remember, username);
    return res;
  },
  // 验证码登录同样使用后端 remember 语义；旧签名不传 remember，读取登录页保存的当前偏好。
  loginByCode: async (username, code, category, captchaId, captchaCode) => {
    const remember = getRememberLogin();
    const res = await api.user.login({
      username,
      password: code,
      category,
      ...(captchaId ? { captchaId } : {}),
      ...(captchaCode ? { captchaCode } : {}),
      remember,
    });
    if (res.data?.accessToken) api.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
    applyLoginSession(res.data, remember, username);
    return res;
  },
});

// 便捷选择器
export const useUserInfo = () => useUserStore((s) => s.userInfo);
export const useMenus = () => useUserStore((s) => s.menus);

/**
 * 响应式登录态 Hook
 *
 * 监听 Token 变更事件（登录/登出/MFA/注册等任意 setToken 路径均触发）。
 */
export function useIsLoggedIn(): boolean {
  const [logged, setLogged] = useState(() => !!api.tokenManager.getToken());

  useEffect(() => {
    const check = () => setLogged(!!api.tokenManager.getToken());
    window.addEventListener(CUBE_TOKEN_EVENT, check);
    return () => window.removeEventListener(CUBE_TOKEN_EVENT, check);
  }, []);

  return logged;
}

/**
 * 登出（联动清理：清菜单/标签 → 清 token → 跳登录页）
 */
export async function logoutAndRedirect(): Promise<void> {
  try {
    await useUserStore.getState().logout();
  } catch {
    // 忽略登出接口失败，仍执行本地清理
  }
  useMenuStore.getState().reset();
  useTabsStore.getState().reset();
  const { loginPageUrl } = getConfig().auth;
  if (!window.location.pathname.startsWith(loginPageUrl)) {
    window.location.href = loginPageUrl;
  }
}

export default useUserStore;
