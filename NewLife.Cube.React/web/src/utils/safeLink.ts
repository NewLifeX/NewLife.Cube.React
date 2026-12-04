/**
 * 安全链接与 HTML 清理（J-04）
 *
 * - 只允许站内相对路径与同源绝对地址跳转，阻断 `javascript:`、`data:` 与外部钓鱼地址
 * - 富文本/Markdown 渲染统一经 DOMPurify 清理
 */
import DOMPurify from 'dompurify';

/** 允许的站内相对路径前缀 */
export function isSafeInternalUrl(url?: string | null): boolean {
  if (!url) return false;
  const value = url.trim();
  if (!value) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  if (value.startsWith('#')) return true;
  try {
    const parsed = new URL(value, window.location.origin);
    return parsed.origin === window.location.origin;
  } catch {
    return false;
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
