/**
 * 账号渠道识别（A-03）
 *
 * 找回密码按账号格式自动选择短信/邮件渠道：
 * - 含 `@` 且符合邮箱格式 → 邮件
 * - 11 位中国大陆手机号 → 短信
 * - 其它 → 无法识别
 */

/** 识别账号对应的验证码渠道 */
export function detectAccountChannel(account: string): 'mail' | 'sms' | null {
  const value = (account || '').trim();
  if (!value) return null;
  if (value.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? 'mail' : null;
  if (/^1\d{10}$/.test(value)) return 'sms';
  return null;
}

export default detectAccountChannel;
