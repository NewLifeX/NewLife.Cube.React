/**
 * URL 与取值工具（对齐 Vue 皮肤 core/utils/url.ts）
 */
import { getFieldValue, setFieldValue } from './caseInsensitive';

/** 字符串转 PascalCase */
export function toPascalCase(str: string): string {
  if (!str) return '';
  return str
    .split(/[-_/\s]+/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join('');
}

/** 字符串转小驼峰 */
export function toCamelCase(str: string): string {
  if (!str) return '';
  const s = str.replace(/[-_](\w)/g, (_, c: string) => (c ? c.toUpperCase() : ''));
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** 路由命名风格 */
export type RouteNamingStyle = 'pascal' | 'kebab';

/** 将 PascalCase/camelCase 转为短横线风格 */
export function toKebabCase(str: string): string {
  return str
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

/** 是否为站外地址（完整 http(s) URL 或协议相对地址） */
export function isExternalUrl(url?: string): boolean {
  return typeof url === 'string' && /^(?:https?:)?\/\//i.test(url);
}

/**
 * 归一化后端菜单 URL
 *
 * - 站外地址原样返回；
 * - 历史菜单的 `~/Admin/User`、`/~/Admin/User` 都按站点根路径 `/Admin/User` 处理；
 * - 合并重复斜杠，按指定风格转换路径段，保留查询参数与 hash。
 *
 * @param url 后端菜单原始地址
 * @param style 路径命名风格，默认 pascal
 * @returns 归一化后的地址
 */
export function normalizeMenuUrl(url: string, style: RouteNamingStyle = 'pascal'): string {
  if (!url || typeof url !== 'string') return url;
  if (isExternalUrl(url)) return url;

  const hashIndex = url.indexOf('#');
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf('?');
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex) : '';
  let rawPath = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;

  // 兼容历史菜单的 ASP.NET 应用根路径前缀（含前导斜杠写法）。
  if (rawPath.startsWith('/~/')) rawPath = rawPath.slice(3);
  else if (rawPath.startsWith('~/')) rawPath = rawPath.slice(2);

  const normalizedPath = rawPath
    .split('/')
    .filter(Boolean)
    .map((segment) => (style === 'kebab' ? toKebabCase(segment) : segment))
    .join('/');
  return `/${normalizedPath}${query}${hash}`;
}

/** 翻转首字母大小写（PascalCase ↔ camelCase） */
export function toPascalAndCamel(str: string): string {
  if (!str) return '';
  const first = str.charAt(0);
  return (first === first.toUpperCase() ? first.toLowerCase() : first.toUpperCase()) + str.slice(1);
}

/**
 * 路由路径 → API 前缀（带前导斜杠，api-core resolveRequestUrl 依赖）
 *
 * 示例：/device/device-profile → /Device/DeviceProfile
 * （实体接口由 api-core 自动补 /api 前缀）
 */
export function routeToApiPrefix(path: string): string {
  const parts = path.split('/').filter(Boolean).map(toPascalCase);
  return parts.length ? `/${parts.join('/')}` : '/';
}

/**
 * 从数据对象中取值：精确匹配优先，未命中再按大小写不敏感匹配。
 *
 * 后端实体 JSON 为 camelCase（name/displayName），字段元数据为 PascalCase（Name/DisplayName），
 * 且注入的扩展字段（IExtend.Items）保持原键大小写（如 AvatarImage），
 * 故统一按「精确 → 大小写不敏感」两级匹配，避免 meta / 数据接口字段名大小写不一致导致取不到值。
 * 服务端保证同一响应中不同大小写的同名字段含义相同（甚至同时返回 userid/userId/userID），
 * 因此精确命中优先、兜底任取一个同名字段都是安全的。
 *
 * @param data 数据对象
 * @param key 字段名（可任意大小写）
 * @returns 字段值；未命中返回 undefined
 */
export function getValueByKey(data: Record<string, unknown> | null | undefined, key: string): unknown {
  return getFieldValue(data, key);
}

/**
 * 按「精确优先、大小写不敏感兜底」写入数据对象。
 * 已存在同键（忽略大小写）则覆盖原键，否则新增。
 *
 * @param data 目标对象
 * @param key 键名（可任意大小写）
 * @param value 值
 */
export function setValueByKey(data: Record<string, unknown>, key: string, value: unknown): void {
  setFieldValue(data, key, value);
}

/**
 * URL 变量替换：将 `/path/{Id}` 替换为 `/path/123`
 *
 * 支持两类占位符（对齐魔方 ListField 模板）：
 * - `{字段名}`：当前行值；
 * - `{page:参数名}`：当前页面查询参数（下钻保上下文）。
 * 未命中时替换为空串，避免暴露模板原文。
 *
 * @param url 含变量占位符的 URL 模板
 * @param row 数据行对象
 * @param pageQuery 当前页面查询参数（可选，用于 `{page:参数名}`）
 * @returns 替换后的 URL
 * @example
 * resolveUrl('/Admin/Log?category=CronJob&linkId={Id}', { Id: 5 }, { q: 'x' })
 * // => '/Admin/Log?category=CronJob&linkId=5'
 * resolveUrl('/Admin/Log?q={page:q}', {}, { q: 'abc' })
 * // => '/Admin/Log?q=abc'
 */
export function resolveUrl(
  url: string,
  row: Record<string, unknown>,
  pageQuery?: Record<string, unknown>,
): string {
  let text = url.replace(/\{page:(\w+)\}/g, (_, key: string) => {
    const val = pageQuery ? getValueByKey(pageQuery, key) : undefined;
    return val === undefined || val === null ? '' : encodeURIComponent(String(val));
  });
  text = text.replace(/\{(\w+)\}/g, (_, key: string) => {
    const val = getValueByKey(row, key);
    return val !== undefined && val !== null ? encodeURIComponent(String(val)) : '';
  });
  return text;
}

/**
 * 解析 URL 查询串为搜索参数对象（外部跳转携带查询条件，如工作台指标卡跳转日志页）
 *
 * 支持：
 * - `dtStart`/`dtEnd` → 时间范围（后端老参数，React 搜索区用 `CreateTime` 数组）
 * - 其余键值直接透传（`success=false`、`category=xxx` 等，后端按参数名解析）
 *
 * @param search URL 查询串（含 ? 或不含均可），如 `?dtStart=...&dtEnd=...&success=false`
 * @returns 搜索参数对象；无查询参数时返回空对象
 * @example
 * parseUrlQuery('?dtStart=2026-08-01&dtEnd=2026-08-31&success=false')
 * // => { dtStart: '2026-08-01', dtEnd: '2026-08-31', success: 'false' }
 */
export function parseUrlQuery(search: string): Record<string, unknown> {
  const q = search.startsWith('?') ? search.slice(1) : search;
  if (!q) return {};

  const rs: Record<string, unknown> = {};
  for (const [k, v] of new URLSearchParams(q).entries()) {
    // 空值忽略，避免空参数干扰查询
    if (v === '') continue;
    rs[k] = v;
  }
  return rs;
}

export default {
  toPascalCase,
  toCamelCase,
  toKebabCase,
  isExternalUrl,
  normalizeMenuUrl,
  routeToApiPrefix,
  getValueByKey,
  setValueByKey,
  resolveUrl,
  parseUrlQuery,
};
