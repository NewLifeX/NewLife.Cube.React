/**
 * 敏感信息脱敏单元测试（SPA-65/SPA-66）
 *
 * 覆盖：敏感键识别、长短值脱敏边界、非敏感值原样返回。
 */
import { describe, expect, it } from 'vitest';
import { isSensitiveName, maskByName, maskSensitive } from '@/utils/sensitive';

describe('isSensitiveName 敏感键识别', () => {
  it('识别密码/令牌/授权/连接串等键（含下划线与短横线写法）', () => {
    expect(isSensitiveName('Password')).toBe(true);
    expect(isSensitiveName('set-cookie')).toBe(true);
    expect(isSensitiveName('Authorization')).toBe(true);
    expect(isSensitiveName('api_key')).toBe(true);
    expect(isSensitiveName('ConnectionString')).toBe(true);
  });

  it('普通键不误判', () => {
    expect(isSensitiveName('User-Agent')).toBe(false);
    expect(isSensitiveName('Content-Type')).toBe(false);
    expect(isSensitiveName('')).toBe(false);
    expect(isSensitiveName(undefined)).toBe(false);
  });
});

describe('maskSensitive 值脱敏', () => {
  it('短值整体替换为 {***}', () => {
    expect(maskSensitive('abc')).toBe('{***}');
    expect(maskSensitive('12345678')).toBe('{***}');
  });

  it('长值保留首尾四位', () => {
    expect(maskSensitive('Bearer abcdefghijklmn')).toBe('Bear***klmn');
  });

  it('空值返回空串', () => {
    expect(maskSensitive('')).toBe('');
    expect(maskSensitive(null)).toBe('');
  });
});

describe('maskByName', () => {
  it('敏感键脱敏，普通键原样', () => {
    expect(maskByName('Authorization', 'Bearer abcdefghijklmn')).toBe('Bear***klmn');
    expect(maskByName('Host', 'example.com')).toBe('example.com');
  });
});
