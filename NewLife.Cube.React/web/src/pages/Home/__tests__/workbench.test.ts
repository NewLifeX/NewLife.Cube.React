/**
 * 工作台快捷入口地址归一化与安全判定单测
 */
import { describe, expect, it } from 'vitest';
import { resolveQuickLink } from '../workbench';

describe('resolveQuickLink 快捷入口地址归一化', () => {
  it('历史 ~/ 与 /~/ 前缀归一为站点根路径，保留查询串、hash 与 kebab 段', () => {
    expect(resolveQuickLink('~/Admin/User')).toEqual({ href: '/Admin/User', external: false });
    expect(resolveQuickLink('/~/Admin/Log?x=1#latest')).toEqual({
      href: '/Admin/Log?x=1#latest',
      external: false,
    });
    expect(resolveQuickLink(' Admin/User ')).toEqual({ href: '/Admin/User', external: false });
    expect(resolveQuickLink('~/admin/log-view?tab=recent')).toEqual({
      href: '/admin/log-view?tab=recent',
      external: false,
    });
    expect(resolveQuickLink('/')).toEqual({ href: '/', external: false });
  });

  it('http(s) 与协议相对站外地址标记为 external，交给新窗口安全打开', () => {
    expect(resolveQuickLink('https://example.com/a?b=1')).toEqual({
      href: 'https://example.com/a?b=1',
      external: true,
    });
    expect(resolveQuickLink('http://example.com/docs')).toEqual({
      href: 'http://example.com/docs',
      external: true,
    });
    expect(resolveQuickLink('//cdn.example.com/x')).toEqual({ href: '//cdn.example.com/x', external: true });
  });

  it('拒绝 javascript:/data:/mailto:、反斜杠与控制字符、空值与站外伪装的站内地址', () => {
    expect(resolveQuickLink('javascript:alert(1)')).toBeNull();
    expect(resolveQuickLink('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(resolveQuickLink('mailto:test@example.com')).toBeNull();
    expect(resolveQuickLink('\\\\evil.example.com/path')).toBeNull();
    expect(resolveQuickLink('/\\evil.example.com/path')).toBeNull();
    expect(resolveQuickLink('/Admin/User\n')).toEqual({ href: '/Admin/User', external: false });
    expect(resolveQuickLink('/Admin/\u0000User')).toBeNull();
    expect(resolveQuickLink('')).toBeNull();
    expect(resolveQuickLink('   ')).toBeNull();
    expect(resolveQuickLink(undefined)).toBeNull();
    expect(resolveQuickLink(null)).toBeNull();
  });
});
