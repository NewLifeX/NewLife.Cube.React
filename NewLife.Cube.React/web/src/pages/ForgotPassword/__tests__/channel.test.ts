/**
 * 找回密码渠道识别测试（A-03）
 */
import { describe, expect, it } from 'vitest';
import { detectAccountChannel } from '@/utils/accountChannel';

describe('detectAccountChannel', () => {
  it('邮箱识别为 mail', () => {
    expect(detectAccountChannel('a@b.com')).toBe('mail');
  });

  it('11 位手机号识别为 sms', () => {
    expect(detectAccountChannel('13800138000')).toBe('sms');
  });

  it('非法格式返回 null', () => {
    expect(detectAccountChannel('')).toBeNull();
    expect(detectAccountChannel('abc')).toBeNull();
    expect(detectAccountChannel('12345')).toBeNull();
    expect(detectAccountChannel('a@')).toBeNull();
  });
});
