/**
 * 敏感信息脱敏（SPA-65 服务器信息 / SPA-66 数据库连接）
 *
 * 规则：按名称判定敏感键（密码、令牌、密钥、Cookie、连接串等），值只保留首尾少量字符，
 * 避免把凭据完整显示在页面上；非敏感值原样返回。
 */

/** 敏感键关键字（小写匹配） */
const SENSITIVE_NAMES = [
  'password',
  'passwd',
  'pwd',
  'secret',
  'token',
  'apikey',
  'api-key',
  'authorization',
  'cookie',
  'credential',
  'privatekey',
  'connectionstring',
  'connstr',
];

/**
 * 判断名称是否为敏感键
 *
 * @param name 键名（如 `Authorization`、`set-cookie`、`Password`）
 * @returns 命中敏感关键字返回 true
 */
export function isSensitiveName(name: string | undefined | null): boolean {
  if (!name) return false;
  const lower = name.replace(/[_\s]/g, '-').toLowerCase();
  return SENSITIVE_NAMES.some((key) => lower.includes(key));
}

/**
 * 脱敏文本值
 *
 * - 空值返回空串
 * - 长度 ≤ 8 时整体替换为 `{***}`
 * - 其余保留前 4 后 4 位，中间以 `***` 代替
 *
 * @param value 原始值
 * @returns 脱敏后的值
 * @example
 * maskSensitive('Bearer abcdefghijklmn') // => 'Bear***klmn'
 */
export function maskSensitive(value: string | undefined | null): string {
  const text = String(value ?? '');
  if (!text) return '';
  if (text.length <= 8) return '{***}';
  return `${text.slice(0, 4)}***${text.slice(-4)}`;
}

/**
 * 按名称脱敏：敏感键走 {@link maskSensitive}，其余原样
 *
 * @param name 键名
 * @param value 值
 * @returns 展示值
 */
export function maskByName(name: string | undefined | null, value: string | undefined | null): string {
  const text = String(value ?? '');
  return isSensitiveName(name) ? maskSensitive(text) : text;
}
