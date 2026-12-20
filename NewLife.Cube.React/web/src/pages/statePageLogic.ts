/**
 * 状态页共享纯逻辑：读取真实错误编号、复制到剪贴板、判断是否有可回退的站内历史。
 */

/**
 * 从路由查询参数读取可展示的错误编号（traceId / errorCode 等），限制长度避免异常长文本。
 * 没有提供时返回空串，页面不展示占位编号。
 *
 * @param query 已解析的查询参数（值可能是字符串、数字或数组）
 * @returns 去掉首尾空白并截断到 80 字符的编号；不存在返回空串
 */
export function readTraceCode(query: Record<string, unknown> | null | undefined): string {
  if (!query) return '';
  for (const key of ['traceId', 'traceID', 'traceid', 'errorCode', 'errorId']) {
    const raw = query[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const text = String(value).trim();
    if (text) return text.slice(0, 80);
  }
  return '';
}

/**
 * 把文本写入剪贴板：优先 Clipboard API，不可用或被拒时退回临时 textarea + execCommand。
 *
 * @param text 要复制的文本
 * @returns 是否复制成功
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  const value = String(text ?? '').trim();
  if (!value) return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // 权限被拒或非安全上下文，继续尝试旧式复制
  }

  if (typeof document === 'undefined') return false;
  let area: HTMLTextAreaElement | null = null;
  try {
    area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area?.remove();
  }
}

/**
 * 读取 history.state.back：只有非空字符串才视为有可回退的站内历史。
 *
 * @param state history.state
 * @returns 可回退地址或 null
 */
export function readHistoryBack(state: unknown): string | null {
  if (!state || typeof state !== 'object') return null;
  const back = (state as { back?: unknown }).back;
  return typeof back === 'string' && back.length > 0 ? back : null;
}
