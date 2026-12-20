/**
 * 安全链接与 HTML 清理（J-04）
 *
 * - 只允许站内相对路径与同源绝对地址跳转，阻断 `javascript:`、`data:` 与外部钓鱼地址
 * - 富文本/Markdown 渲染统一经 DOMPurify 清理
 */
import DOMPurify from 'dompurify';

/** 登录背景地址最大长度（与 Vue 后端配置限制一致） */
const MAX_LOGIN_BACKGROUND_LENGTH = 2048;

/** 登录背景只允许 HTTPS 或单斜杠站内绝对路径；拒绝协议相对地址、引号、反斜杠、尖括号和空白 */
const LOGIN_BACKGROUND_PATTERN = /^(?:https:\/\/|\/(?!\/))[^\s"'\\<>]+$/i;

/** 是否包含控制字符（会破坏内联样式声明或认证回跳地址） */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** 认证回跳地址禁止包含控制字符或反斜杠 */
function hasUnsafeRedirectCharacter(value: string): boolean {
  return value.includes('\\') || hasControlCharacter(value);
}

/** 允许的站内相对路径前缀 */
export function isSafeInternalUrl(url?: string | null): boolean {
  if (!url) return false;
  const value = url.trim();
  if (!value) return false;
  if (hasUnsafeRedirectCharacter(value)) return false;
  if (value.startsWith('#')) return true;
  // 单斜杠站内路径：再经 URL 解析确认没有通过反斜杠/编码等方式跳到外站
  if (value.startsWith('/') && !value.startsWith('//')) {
    try {
      const parsed = new URL(value, window.location.origin);
      return parsed.origin === window.location.origin;
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(value, window.location.origin);
    return parsed.origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * 清理登录页背景地址，阻止不可信值进入内联 `url("...")`
 *
 * 仅允许 `https://` 外链或单斜杠站内绝对路径；`http://`、`javascript:`、`data:`、
 * 协议相对 `//host`、含引号/空白/控制字符/反斜杠/尖括号或超过 2048 字符的地址一律拒绝。
 *
 * @param value 站点配置中的登录背景地址
 * @returns 合法地址（去除首尾空白）；非法或空值返回空字符串
 */
export function sanitizeLoginBackground(value: unknown): string {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (!url || url.length > MAX_LOGIN_BACKGROUND_LENGTH) return '';
  if (hasControlCharacter(url)) return '';
  if (!LOGIN_BACKGROUND_PATTERN.test(url)) return '';
  if (/^https:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      if (!parsed.hostname || parsed.username || parsed.password) return '';
    } catch {
      return '';
    }
  }
  return url;
}

/**
 * 规范化登录后的回跳地址，只允许同源站内路径，避免开放重定向与认证死循环
 *
 * - 拒绝反斜杠、控制字符、协议相对地址、外站与带凭据的地址；
 * - 回退到登录/加载/未授权页的地址统一回落首页，避免登录后再次进入认证页；
 * - 保留站内路径的查询串，丢弃 hash（hash 可能携带 SSO 令牌，不应作为回跳目标）。
 *
 * @param value 原始 redirect 参数
 * @returns 安全的站内路径；非法值返回 `/`
 */
export function normalizeAuthRedirect(value: unknown): string {
  if (typeof value !== 'string') return '/';
  const raw = value.trim();
  if (!raw || hasUnsafeRedirectCharacter(raw)) return '/';
  if (!raw.startsWith('/') && !/^https?:\/\//i.test(raw)) return '/';
  try {
    const parsed = new URL(raw, window.location.origin);
    if (parsed.origin !== window.location.origin || parsed.username || parsed.password) return '/';
    if (/^\/(?:login|loading|unauthorized)(?:\/)?$/i.test(parsed.pathname)) return '/';
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return '/';
  }
}

/**
 * 安全的站内跳转：非站内地址返回 false，不执行跳转
 *
 * @param url 目标地址
 * @returns 是否已跳转
 */
export function safeNavigate(url?: string | null): boolean {
  if (!isSafeInternalUrl(url)) return false;
  window.location.assign(url!);
  return true;
}

/**
 * 清理 HTML（移除脚本、事件属性、内联 javascript 等）
 *
 * @param html 原始 HTML
 * @returns 安全 HTML
 */
export function sanitizeHtml(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'style'],
  });
}

/**
 * 清理后端富文本字段的 HTML（保留排版样式，禁止脚本/内联事件/危险容器）
 *
 * 与 `sanitizeHtml` 的差异：保留 `style` 以便富文本排版不丢，但移除所有
 * `on*` 事件属性（DOMPurify 默认行为）与脚本类标签。
 *
 * @param html 原始 HTML
 * @returns 安全 HTML
 */
export function sanitizeRichHtml(html: string): string {
  if (!html) return '';
  return DOMPurify.sanitize(html, {
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['srcdoc', 'formaction', 'xlink:href'],
  });
}

/**
 * 清理 Markdown 渲染后的 HTML（允许表格/代码等结构，禁止脚本与表单）
 *
 * @param html 渲染后的 HTML
 * @returns 安全 HTML
 */
export function sanitizeMarkdownHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ADD_ATTR: ['target', 'rel'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
  });
}
