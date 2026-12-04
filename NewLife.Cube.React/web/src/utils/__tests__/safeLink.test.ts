/**
 * 安全链接与 HTML 清理测试（J-04）
 */
import { describe, expect, it } from 'vitest';
import { isSafeInternalUrl, sanitizeHtml, sanitizeRichHtml } from '@/utils/safeLink';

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
});

describe('sanitizeRichHtml', () => {
  it('保留富文本样式，移除脚本与内联事件', () => {
    const html = sanitizeRichHtml('<p style="color:red" onmouseover="alert(1)">x</p><script>alert(2)</script>');
    expect(html).toContain('style="color:red"');
    expect(html).not.toContain('<script');
    expect(html.toLowerCase()).not.toContain('onmouseover');
  });
});
