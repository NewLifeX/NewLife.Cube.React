/**
 * 服务端字段名大小写兼容（精确匹配优先，大小写不敏感兜底）
 *
 * 服务端可能调整返回字段的大小写（如 userId/userid/userID），并约定同一响应中
 * 不同大小写的同名字段含义相同、取值一致。前端读取字段时统一按「精确匹配优先、
 * 大小写不敏感兜底」，避免字段名变化导致页面取不到值。
 *
 * `caseInsensitive` 返回惰性 Proxy：不复制、不改写原始数据，只在属性读取未命中
 * 精确键时按大小写不敏感查找自有键；`Object.keys`、`JSON.stringify`、数组遍历
 * 等行为与原始数据一致。
 */

/** 可包装的数据：数组或普通对象（Date/Blob/Map 等宿主对象保持原样） */
function isPlainData(value: unknown): value is Record<string, unknown> | unknown[] {
  if (value === null || typeof value !== 'object') return false;
  // 排除全局原型对象（读取 __proto__ 时可能命中），避免代理污染公共原型
  if (value === Object.prototype || value === Array.prototype) return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === Object.prototype || proto === null;
}

/**
 * 解析字段名：精确匹配优先，未命中再按大小写不敏感匹配自有键
 *
 * @param data 数据对象
 * @param key 字段名（任意大小写）
 * @returns 数据对象中实际存在的键名；未命中返回 undefined
 * @example
 * resolveKey({ UserId: 5 }, 'userId') // 'UserId'
 * resolveKey({ Name: 'x', name: 'y' }, 'name') // 'name'（精确优先）
 */
export function resolveKey(data: unknown, key: string): string | undefined {
  if (!data || typeof data !== 'object' || !key) return undefined;

  const record = data as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(record, key)) return key;

  const lower = key.toLowerCase();
  for (const name of Object.keys(record)) {
    if (name.toLowerCase() === lower) return name;
  }
  return undefined;
}

/**
 * 读取字段值：精确匹配优先，未命中再按大小写不敏感匹配
 *
 * @param data 数据对象
 * @param key 字段名（任意大小写）
 * @returns 字段值；未命中返回 undefined
 */
export function getFieldValue<T = unknown>(data: unknown, key: string): T | undefined {
  const name = resolveKey(data, key);
  return name === undefined ? undefined : ((data as Record<string, unknown>)[name] as T);
}

/**
 * 写入字段值：优先覆盖精确键，其次覆盖大小写不敏感的已存在键，都没有才新增
 *
 * @param data 数据对象
 * @param key 字段名（任意大小写）
 * @param value 字段值
 */
export function setFieldValue(data: unknown, key: string, value: unknown): void {
  if (!data || typeof data !== 'object' || !key) return;
  const record = data as Record<string, unknown>;
  record[resolveKey(record, key) ?? key] = value;
}

/** 原始对象 → 代理缓存（同一对象复用同一代理，保持引用稳定） */
const proxies = new WeakMap<object, object>();

/** 已包装的代理集合，避免重复套壳 */
const wrapped = new WeakSet<object>();

/** 读取属性值：嵌套的普通对象/数组递归包装，保证任意层级都可大小写不敏感访问 */
function wrapValue(value: unknown): unknown {
  if (!isPlainData(value)) return value;
  if (wrapped.has(value)) return value;

  const cached = proxies.get(value);
  if (cached) return cached;

  const proxy = new Proxy(value, handler);
  proxies.set(value, proxy);
  wrapped.add(proxy);
  return proxy;
}

const handler: ProxyHandler<Record<string, unknown> | unknown[]> = {
  get(target, prop) {
    // 精确匹配优先；原型链属性（数组 length/map 等）保持原语义
    if (typeof prop !== 'string' || Reflect.has(target, prop)) {
      return wrapValue(Reflect.get(target, prop, target));
    }

    const name = resolveKey(target, prop);
    return wrapValue(Reflect.get(target, name ?? prop, target));
  },
  has(target, prop) {
    return Reflect.has(target, prop) || (typeof prop === 'string' && resolveKey(target, prop) !== undefined);
  },
  set(target, prop, value) {
    const name = typeof prop === 'string' ? resolveKey(target, prop) : undefined;
    return Reflect.set(target, name ?? prop, value, target);
  },
  deleteProperty(target, prop) {
    const name = typeof prop === 'string' ? resolveKey(target, prop) : undefined;
    return Reflect.deleteProperty(target, name ?? prop);
  },
};

/**
 * 包装为大小写不敏感的数据访问代理（精确匹配优先，大小写兜底）
 *
 * 仅包装普通对象与数组，Date/Blob 等宿主对象与原始值原样返回；
 * 同一对象重复包装返回同一代理，可用于接口响应数据、JSON 解析结果等。
 *
 * @param value 原始数据
 * @returns 支持大小写不敏感读取的数据
 * @example
 * const row = caseInsensitive({ UserId: 5 });
 * row.userId // 5
 */
export function caseInsensitive<T>(value: T): T {
  return wrapValue(value) as T;
}

/**
 * 把接口响应体换成大小写不敏感访问（供 API 响应钩子复用）
 *
 * @param response axios 响应对象（需含 data 字段）
 */
export function wrapResponseData(response: { data?: unknown } | null | undefined): void {
  if (!response || typeof response !== 'object') return;
  response.data = caseInsensitive(response.data);
}

export default { resolveKey, getFieldValue, setFieldValue, caseInsensitive, wrapResponseData };
