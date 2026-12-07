/**
 * 列表分享（K-01 / SPA-61）
 *
 * 清单要求「按权限生成包含当前查询条件的限时分享入口，限定访问范围，展示有效期及复制操作」。
 *
 * 现状：后端尚未提供分享接口（清单标注「接口待补」）。本模块不伪造分享令牌，
 * 生成的是**站内可用**的「查询条件链接」，并在界面上明确说明「仅对具备该页面权限的登录用户有效、无失效期限」，
 * 避免把普通链接误当作限时分享。后端补齐分享接口后，只需把 {@link buildShareUrl} 换成服务端返回的令牌地址。
 */

/**
 * 生成包含当前查询条件的分享地址
 *
 * @param pathname 当前页面路径，如 `/Admin/Log`
 * @param query 当前查询条件（数组值按重复参数展开，空值忽略）
 * @param origin 站点源（默认 `window.location.origin`，便于测试注入）
 * @returns 完整分享地址
 * @example
 * buildShareUrl('/Admin/Log', { q: 'error', success: 'false' })
 * // => 'https://host/Admin/Log?q=error&success=false'
 */
export function buildShareUrl(pathname: string, query: Record<string, unknown>, origin?: string): string {
  const base = origin ?? (typeof window === 'undefined' ? '' : window.location.origin);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) if (item !== undefined && item !== null && item !== '') search.append(key, String(item));
    } else {
      search.append(key, String(value));
    }
  }
  const text = search.toString();
  return `${base}${pathname}${text ? `?${text}` : ''}`;
}

/**
 * 复制文本到剪贴板（失败时回退 `document.execCommand`，兼容非安全上下文）
 *
 * @param text 待复制文本
 * @returns 是否复制成功
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 回退到 execCommand */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
