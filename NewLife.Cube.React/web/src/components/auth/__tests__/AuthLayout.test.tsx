/**
 * 认证壳层安全：版权清洗、背景 URL 白名单与 allowSwitch/locked 隐藏语言入口。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import AuthLayout from '../AuthLayout';

const h = vi.hoisted(() => ({
  siteConfig: null as null | Record<string, unknown>,
}));

vi.mock('@/stores/site', () => ({
  useSiteStore: (selector: (state: { config: unknown }) => unknown) =>
    selector({ config: h.siteConfig }),
}));
vi.mock('@/components/LanguageSwitch', () => ({
  default: () => <button data-testid="language-switch">L</button>,
}));

function renderLayout(props: Partial<React.ComponentProps<typeof AuthLayout>> = {}) {
  return render(
    <AuthLayout title="登录" brandTitle="魔方" {...props}>
      <div>form-body</div>
    </AuthLayout>,
  );
}

describe('AuthLayout 安全与语言策略', () => {
  beforeEach(() => {
    h.siteConfig = null;
  });

  it('版权先经 DOMPurify 清洗：保留允许的 HTML，移除脚本与 img onerror', () => {
    const { container } = renderLayout({
      copyright: '<b>© NewLife</b><img src="x" onerror="alert(1)"><script>alert(2)</script>',
    });
    const footer = container.querySelector('.cube-auth-card-footer') as HTMLElement;
    expect(footer).not.toBeNull();
    expect(footer.innerHTML).toContain('<b>© NewLife</b>');
    expect(footer.innerHTML.toLowerCase()).not.toContain('onerror');
    expect(footer.innerHTML.toLowerCase()).not.toContain('<script');
    expect(footer.querySelector('img')?.getAttribute('onerror')).toBeNull();
  });

  it('合法 HTTPS/站内背景写入 backgroundImage，危险背景不写样式', () => {
    const valid = renderLayout({ background: 'https://cdn.example.com/bg.webp' });
    const validLayout = valid.container.querySelector('.cube-auth-layout') as HTMLElement;
    expect(validLayout.style.backgroundImage).toContain('https://cdn.example.com/bg.webp');
    valid.unmount();

    for (const value of [
      'javascript:alert(1)',
      'http://cdn.example.com/bg.png',
      '//evil.example/bg.png',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'https://cdn.example.com/a"b.png',
      'url(https://cdn.example.com/bg.png)',
    ]) {
      const invalid = renderLayout({ background: value });
      const layout = invalid.container.querySelector('.cube-auth-layout') as HTMLElement;
      expect(layout.style.backgroundImage, value).toBe('');
      invalid.unmount();
    }
  });

  it('站点 allowSwitch=false 时认证壳层不渲染语言入口', () => {
    h.siteConfig = { language: { allowSwitch: false } };
    renderLayout();
    expect(screen.queryByTestId('language-switch')).not.toBeInTheDocument();
  });

  it('站点 locked=true 时同样不渲染语言入口；允许切换时保留入口', () => {
    h.siteConfig = { language: { locked: true, allowSwitch: true } };
    const locked = renderLayout();
    expect(screen.queryByTestId('language-switch')).not.toBeInTheDocument();
    locked.unmount();

    h.siteConfig = { language: { allowSwitch: true, locked: false } };
    renderLayout();
    expect(screen.getByTestId('language-switch')).toBeInTheDocument();
  });
});
