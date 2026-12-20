/**
 * 安全链接与 HTML 清理测试（J-04）
 */
import { describe, expect, it } from 'vitest';
import {
  isSafeInternalUrl,
  normalizeAuthRedirect,
  sanitizeHtml,
  sanitizeLoginBackground,
  sanitizeRichHtml,
} from '@/utils/safeLink';

describe('isSafeInternalUrl', () => {
  it('站内相对路径与同源地址允许', () => {
    expect(isSafeInternalUrl('/Admin/User')).toBe(true);
    expect(isSafeInternalUrl('#screen')).toBe(true);
    expect(isSafeInternalUrl(`${window.location.origin}/Admin/User`)).toBe(true);
  });

  it('javascript: / data: / 外站拒绝', () => {
    expect(isSafeInternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeInternalUrl('data:text/html,<script>')).toBe(false);
    expect(isSafeInternalUrl('//evil.example.com/x')).toBe(false);
    expect(isSafeInternalUrl('https://evil.example.com/x')).toBe(false);
  });
});

describe('sanitizeHtml', () => {
  it('移除 script 与事件属性', () => {
    const html = sanitizeHtml('<div onclick="alert(1)">x</div><script>alert(2)</script>');
    expect(html).not.toContain('<script');
    expect(html.toLowerCase()).not.toContain('onclick');
    expect(html).toContain('x');
  });

  it('清理版权中的 img onerror 与脚本', () => {
    const html = sanitizeHtml('<span>© NewLife</span><img src="x" onerror="alert(1)"><script>alert(2)</script>');
    expect(html).toContain('© NewLife');
    expect(html.toLowerCase()).not.toContain('onerror');
    expect(html.toLowerCase()).not.toContain('<script');
  });
});

describe('sanitizeRichHtml', () => {
  it('保留富文本样式，移除脚本与内联事件', () => {
    const html = sanitizeRichHtml('<p style="color:red" onmouseover="alert(1)">x</p><script>alert(2)</script>');
    expect(html).toContain('style="color:red"');
    expect(html).not.toContain('<script');
    expect(html.toLowerCase()).not.toContain('onmouseover');
  });
});

describe('sanitizeLoginBackground', () => {
  it('仅接受 HTTPS 与单斜杠站内绝对路径并去除首尾空白', () => {
    expect(sanitizeLoginBackground('https://cdn.example.com/bg.webp')).toBe('https://cdn.example.com/bg.webp');
    expect(sanitizeLoginBackground('  /uploads/bg.webp  ')).toBe('/uploads/bg.webp');
  });

  it.each([
    '',
    '   ',
    'http://cdn.example.com/bg.png',
    '//evil.example/bg.png',
    'javascript:alert(1)',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'https://cdn.example.com/a b.png',
    "https://cdn.example.com/a'b.png",
    'https://cdn.example.com/a"b.png',
    '/\\evil.png',
    'https://cdn.example.com/a\nb.png',
    'https://cdn.example.com/a<b.png',
    'https://cdn.example.com/' + 'a'.repeat(2048),
    'https://user:pass@cdn.example.com/bg.png',
  ])('拒绝危险或超长背景地址 %s', (value) => {
    expect(sanitizeLoginBackground(value)).toBe('');
  });
});

describe('normalizeAuthRedirect', () => {
  it('保留站内路径与查询参数，丢弃 hash', () => {
    expect(normalizeAuthRedirect('/orders/42?tab=detail#secret')).toBe('/orders/42?tab=detail');
    expect(normalizeAuthRedirect(`${window.location.origin}/profile/security`)).toBe('/profile/security');
  });

  it.each([
    '',
    '   ',
    'https://evil.example/phish',
    '//evil.example/a',
    '/\\evil.example/a',
    'javascript:alert(1)',
    '/login',
    '/loading',
    '/unauthorized',
    'https://user:pass@' + 'example.com/a',
  ])('拒绝外站、危险协议与认证循环 %s', (value) => {
    expect(normalizeAuthRedirect(value)).toBe('/');
  });
});
