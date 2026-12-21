/**
 * 列表/详情链接模板的行值校验。
 *
 * 后端链接模板可含 `{Field}`（当前行字段）与 `{page:参数}`（当前查询参数）。
 * `{Field}` 缺失时 resolveUrl 会把它替换成空串，直接渲染就会得到 `?traceId=` 这类坏链接；
 * 这里集中判断模板占位符是否都有值，列表列与日志详情共用同一口径。
 */
import { getValueByKey } from '@/utils/url';

/** 链接模板是否声明了占位符（纯静态 URL 没有占位符） */
export function hasLinkPlaceholder(template: string): boolean {
  return /\{(?:page:)?\w+\}/.test(template);
}

/**
 * 链接模板的行占位符是否全部有值。
 *
 * 无行占位符时返回 true；含 `{TraceId}`、`{Id}` 等多个行占位符时，任一缺失都返回 false，
 * 避免 resolveUrl 把缺失项替换成空串后生成错误链接（如 `?a=1&b=`）。
 * `{page:参数名}` 属于可选下钻上下文，不计入行值校验，仍由 resolveUrl 按原契约解析。
 */
export function linkTemplateHasValue(template: string, row: Record<string, unknown>): boolean {
  const placeholders = Array.from(template.matchAll(/\{(?!page:)(\w+)\}/g), (m) => m[1]);
  return placeholders.every((name) => {
    const value = getValueByKey(row, name);
    return value !== null && value !== undefined && value !== '';
  });
}
