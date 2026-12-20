/**
 * 工作台纯逻辑：快捷入口地址归一化与安全打开判定。
 */
import { isExternalUrl, normalizeMenuUrl } from '@/utils/url';

/** 快捷入口的安全打开目标 */
export interface QuickLinkTarget {
  /** 最终 href（站内地址已归一化，站外地址保持 http(s) 绝对地址） */
  href: string;
  /** 是否站外地址（新窗口 + noopener noreferrer 打开） */
  external: boolean;
}

/**
 * 解析快捷入口地址：
 * - 历史 `~/Admin/User`、`/~/Admin/User` 归一为站点根路径；
 * - 保留查询串、hash 与命名风格（如 kebab 段不强行改写）；
 * - 仅允许站内相对路径、`http(s)://` 与协议相对 `//` 站外地址；
 * - `javascript:`、`data:` 等其它协议、含控制字符或反斜杠的地址一律拒绝。
 *
 * @param raw 后端下发的原始地址
 * @returns 安全目标；非法或空地址返回 null
 * @example
 * resolveQuickLink('~/Admin/Log?tab=1') // => { href: '/Admin/Log?tab=1', external: false }
 * resolveQuickLink('javascript:alert(1)') // => null
 */
export function resolveQuickLink(raw?: string | null): QuickLinkTarget | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  // 控制字符可能拆开协议名；反斜杠会被浏览器当作斜杠导致 `//evil` 绕过
  if (value.includes('\\') || [...value].some((ch) => ch.charCodeAt(0) <= 0x1f || ch.charCodeAt(0) === 0x7f)) {
    return null;
  }

  if (isExternalUrl(value)) {
    // isExternalUrl 只接受 http(s):// 与 //；站外地址统一新窗口安全打开
    return /^(?:https?:)?\/\//i.test(value) ? { href: value, external: true } : null;
  }
  // 其它带协议的地址（javascript:、data:、mailto: 等）不走 SPA 路由
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;

  const normalized = normalizeMenuUrl(value);
  if (!normalized.startsWith('/') || normalized.startsWith('//')) return null;
  return { href: normalized, external: false };
}
