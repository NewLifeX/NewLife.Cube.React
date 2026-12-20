/**
 * 全局 API 客户端（对齐 Vue 皮肤 composables/useCubeApi.ts）
 *
 * 基于 @newlifex/cube 创建统一实例，提供：
 * - 实体/页面接口（page/client）→ 自动补 /api 前缀
 * - 服务接口（user/menu/config：/Auth /Cube /Sso）→ 同源不带 /api
 * - 统一错误处理：字段级错误 / 业务错误 / 401 未授权
 */
import {
  createApiClient,
  createCubeApi,
  clearPageMetaCache,
  getServiceBaseUrl,
  type CubeApi,
  type TokenStorage,
} from '@newlifex/cube';
import { getConfig } from '@/configure';
import { getCurrentLanguage, t } from '@/i18n';
import { getMessage } from '@/utils/antdApp';
import { wrapResponseData } from '@/utils/caseInsensitive';
import { emitFieldErrors } from '@/utils/fieldErrors';
import { getTenantHeaders } from './tenantHeader';
import { CUBE_TOKEN_EVENT } from './tokenEvents';
import {
  createTokenRefreshPolicy,
  removeRefreshToken,
  revokeRefreshSession,
} from '@/utils/tokenRefresh';

export { CUBE_TOKEN_EVENT } from './tokenEvents';

/** 从 Cookie 读取指定键（localStorage 丢失时回退） */
function readCookie(key: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${key}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * 最近一次读取到的有效令牌
 *
 * 共享包在业务码 401 时会**先** `clearToken()` 再回调 `onUnauthorized`，
 * 调用方拿不到被清掉的令牌；这里在每次读取时留一份，供辅助接口偶发 401 时恢复会话。
 */
let lastValidToken: string | null = null;

/**
 * 双通道 Token 存储：localStorage 优先 + Cookie 兜底
 *
 * 「保存密码」登录后 token 同时写入持久 Cookie（对齐 MVC 版写 365 天 Cookie 的行为），
 * 当 localStorage 被浏览器清理但 Cookie 保留时，仍可从 Cookie 恢复登录态免登录。
 */
const tokenStorage: TokenStorage = {
  getToken: () => {
    const token = localStorage.getItem('token') ?? readCookie('token');
    if (token) lastValidToken = token;
    return token;
  },
  setToken: (t, expireIn) => {
    // 新登录/换号的访问令牌使旧刷新会话立即失效；随后由登录完成流程授予新资格
    revokeRefreshSession();
    removeRefreshToken();
    lastValidToken = t;
    localStorage.setItem('token', t);
    // 有有效期（保存密码=365 天）写持久 Cookie，否则会话级
    const exp = expireIn && expireIn > 0 ? `; max-age=${expireIn}` : '';
    document.cookie = `token=${encodeURIComponent(t)}; path=/; SameSite=Lax${exp}`;
    window.dispatchEvent(new Event(CUBE_TOKEN_EVENT));
  },
  clearToken: () => {
    revokeRefreshSession();
    removeRefreshToken();
    localStorage.removeItem('token');
    document.cookie = 'token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    window.dispatchEvent(new Event(CUBE_TOKEN_EVENT));
  },
};

// Token 变更（登录/登出/切换账号）时清空页面元数据缓存，避免串用上一账号的页面配置
window.addEventListener(CUBE_TOKEN_EVENT, () => clearPageMetaCache());

// 同一响应若携带 fieldErrors，onFieldError 会弹出更精确的字段提示；
// 此处标记抑制紧随其后的 onBusinessError，避免"操作失败！xxx"与"xxx"重复弹出
let fieldErrorShown = false;

/** 允许 401 软失败的辅助接口前缀（不打断会话，由调用方降级/重试）
 *
 * `/Cube/*` 为服务端点（菜单 / 地区 / LOV / 配置 / 头像）：并发下后端会瞬时返回
 * code=401（同一时刻 `/Auth/Info` 正常），属于权限缓存刷新窗口问题。
 * 这些接口失败只影响局部功能，不应把用户踢下线；真正的会话失效会由实体接口 401 兜住。
 */
const SOFT_401_PREFIXES = ['/Cube/'];

// ── 统一错误处理（实体客户端与服务客户端共用）────────────────────
const handleFieldError = (fieldErrors: { field: string; message: string }[]) => {
  // 广播给当前页面的表单，就地显示到字段下方（D-04）
  emitFieldErrors(fieldErrors as never);
  // 统一展示字段级验证错误（如"编码不可以为空！"）
  fieldErrorShown = true;
  getMessage().error(fieldErrors.map((e) => e.message).join('；'));
};

const handleBusinessError = (_code: number, msg: string) => {
  // 449 是登录二步验证的中间状态，由登录页接管展示，不应先弹“操作失败”
  if (_code === 449) return;
  // 微任务中执行：若同一响应已通过 onFieldError 弹出字段级错误则跳过
  Promise.resolve()
    .then(() => {
      if (fieldErrorShown) return;
      getMessage().error(msg);
    })
    .finally(() => {
      fieldErrorShown = false;
    });
};

/** HTTP 层错误：403 本页提示、429 限流提示、5xx 保留 traceId、网络错误兜底 */
const handleResponseError = (info: { status?: number; isNetwork: boolean; message: string; description: string; data?: unknown }) => {
  const { status } = info;
  if (status === 403) {
    getMessage().error(info.description || info.message || t('没有权限执行该操作'));
    return;
  }
  if (status === 429) {
    // 无法读取 Retry-After 时给固定冷却提示，避免用户连续点击放大限流
    getMessage().warning(info.message || t('请求过于频繁，请稍后再试'));
    return;
  }
  if (status && status >= 500) {
    const traceId = info.data && typeof info.data === 'object' ? (info.data as Record<string, unknown>).traceId : undefined;
    getMessage().error(`${info.message || t('服务器内部错误')}${traceId ? `（traceId: ${String(traceId)}）` : ''}`);
    return;
  }
  if (info.isNetwork) {
    getMessage().error(info.message || t('网络错误，请稍后重试'));
  }
};

const handleUnauthorized = (url?: string) => {
  // 记录触发登录跳转的请求（HTTP 401 或业务 code=401），便于排查共享会话被何处打断
  console.warn(`[cube] unauthorized: ${url ?? '-'}`);
  // 辅助接口的偶发 401 不打断会话：菜单失败只影响导航，不应把用户踢下线。
  // 并发下 /Auth/Info 正常而 /Cube/MenuTree 返回 code=401，属后端权限缓存刷新窗口的瞬时问题。
  if (url && SOFT_401_PREFIXES.some((p) => url.startsWith(p)) && lastValidToken) {
    tokenStorage.setToken(lastValidToken);
    return;
  }
  // 401 → 清除 token 并跳转登录页（避免在登录页重复跳转）
  const { pathname } = window.location;
  const { loginPageUrl } = getConfig().auth;
  if (!pathname.startsWith(loginPageUrl)) {
    window.location.href = `${loginPageUrl}?r=${encodeURIComponent(pathname + window.location.search)}`;
  }
};

/** 公共请求配置（令牌只走 Authorization 头，不放 URL） */
const commonOptions = {
  tokenStorage,
  tokenRefresh: createTokenRefreshPolicy(),
  tokenHeaderPrefix: getConfig().request.tokenHeaderPrefix ?? 'Bearer ',
  timeout: getConfig().request.timeout,
  // 元数据缓存按语言隔离；账号切换由 token 事件清空，租户切换会刷新页面
  metaCacheScope: () => getCurrentLanguage(),
  // 接入附加请求头（如多租户 X-Tenant），实体/服务两条链均生效
  // Accept-Language 与 i18n 当前语言保持一致，后端按同一条链路返回本地化消息
  additionalRequestHeaders: () => {
    const extra = getConfig().request.additionalRequestHeaders;
    const headers = !extra ? {} : typeof extra === 'function' ? extra() : extra;
    // 登录阶段需要把 ?tenant= 带到登录请求上（后端优先读 Cookie，但首次登录还没有 Cookie）
    return { 'Accept-Language': getCurrentLanguage(), ...getTenantHeaders(), ...headers };
  },
  // 服务端可能调整返回字段的大小写（如 userId/userid/userID，甚至同时返回多个同义键）：
  // 响应数据统一套一层惰性大小写不敏感代理，读取时精确匹配优先、大小写兜底，
  // 实体/页面/服务接口（含 /meta 元数据）全部生效，无需在每个调用点手写别名。
  onResponseHook: (response: { data?: unknown }) => wrapResponseData(response as never),
  onFieldError: handleFieldError,
  onBusinessError: handleBusinessError,
  onResponseError: handleResponseError,
  onUnauthorized: handleUnauthorized,
};

/**
 * 全局 CubeApi 实例
 */
export const api: CubeApi = createCubeApi({
  ...commonOptions,
  baseURL: getConfig().request.baseUrl,
});

// 服务客户端不需要 tokenStorage/metaCacheScope（由实体客户端统一管理令牌与元数据缓存）
const {
  tokenStorage: _tokenStorage,
  metaCacheScope: _metaCacheScope,
  ...serviceOptions
} = commonOptions;

/**
 * 服务接口客户端（`/Notify/*`、`/Ai/*`、`/Auth/*` 等同源、后端路由不带 `/api` 前缀）
 *
 * 与实体客户端共用令牌、附加请求头与统一错误处理，避免手拼地址时误加 `/api`。
 */
export const serviceClient = createApiClient({
  ...serviceOptions,
  baseURL: getServiceBaseUrl(getConfig().request.baseUrl),
  tokenManager: api.tokenManager,
});

/**
 * 静默错误版服务接口客户端
 *
 * 与 serviceClient 共用令牌、附加请求头、响应钩子与未授权处理，但不在全局拦截器弹 toast。
 * 适用于页面自行展示加载/错误状态的接口（如「我的租户」），避免同一错误在拦截器和页面重复提示。
 */
export const silentServiceClient = createApiClient({
  ...serviceOptions,
  onBusinessError: undefined,
  onFieldError: undefined,
  onResponseError: undefined,
  baseURL: getServiceBaseUrl(getConfig().request.baseUrl),
  tokenManager: api.tokenManager,
});

export default api;
